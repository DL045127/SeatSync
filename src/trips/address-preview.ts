// Compute an address preview from frozen durations (docs/ARCHITECTURE-v2.md
// sections 5 and 6): carry over the still-relevant observations of an earlier
// preview, resolve identical endpoints locally, fetch missing legs with a
// credit-bounded matrix plan, project edges, run the same exact and greedy
// matchers, and assemble the evidence and public summary.
//
// The routing adapter is touched only when something must actually be fetched.
// A rematch whose required legs are all carried over or local therefore
// publishes even while routing is unavailable.

import { isDeepStrictEqual } from "node:util";
import { computeMatch, greedyMatch, type MatchInput } from "../matching/index.ts";
import { buildCostLookup, edgeKey, type SharedPickupResult } from "../matching/types.ts";
import { groupSharedPickups, priceSharedPickups } from "../matching/shared-pickup/plan.ts";
import { matchingDeadline, SharedPickupRunner } from "../matching/shared-pickup/runner.ts";
import { TransientFailure } from "../contracts/errors.ts";
import { PreviewDeadline } from "../db/deadline.ts";
import {
  type AddressRoster,
  type DirectedPair,
  type Leg,
  identicalCoordinates,
  legKey,
  projectCoordinateAddressMatchInput,
  requiredPairs,
  resolveIdentical,
  retentionPairs,
} from "../matching/address.ts";
import type { ProviderName } from "../locations/snapshot.ts";
import { validateCells, type RoutingAdapter } from "../routing/index.ts";
import { planMatrix, type MatrixPrediction } from "../routing/matrix.ts";
import {
  type AddressEvidence,
  type EstimateSummary,
  addressAlgorithmId,
  buildEvidence,
  buildDetailedSummary,
} from "./address-evidence.ts";
import { addressCounters } from "./address-metrics.ts";

/** Where fresh observations come from. The adapter is built lazily, only if needed. */
export interface LegSource {
  provider: ProviderName;
  policyId: string;
  adapter: () => RoutingAdapter;
  signal?: AbortSignal;
  settled?: Map<string, Leg>;
  /** Required legs that already had an ID match before coordinate and workspace reuse. */
  baselineKnown?: ReadonlySet<string>;
  recordBatch?: (observations: ReadonlyArray<{ pair: DirectedPair; leg: Leg }>) => void;
  match?: { tripId: string; deadline: PreviewDeadline; signal: AbortSignal };
}

export interface AddressPreviewComputation {
  algorithmVersion: string;
  optimal: SharedPickupResult;
  greedy: SharedPickupResult;
  evidence: AddressEvidence;
  summary: EstimateSummary;
  /** Logical misses filled by routing. A matrix can bill more or fewer physical cells. */
  fetchedCells: number;
  matrix?: MatrixPrediction;
  matcherMs: number;
}

const solver = new SharedPickupRunner();

function assertMatchingTime(end: number, signal: AbortSignal) {
  signal.throwIfAborted();
  if (performance.now() >= end) {
    throw new TransientFailure("MATCHING_UNAVAILABLE", "The matching deadline expired. Retry the preview.");
  }
}

export async function matchSharedPickups(roster: AddressRoster, input: MatchInput, context: {
  tripId: string; signal: AbortSignal; previewEnd: number; matchingStartedAt: number;
}) {
  const { problem, stopOf, requiresWorker } = groupSharedPickups(roster, input);
  const { tripId, signal, previewEnd, matchingStartedAt } = context;
  const matchingEnd = matchingDeadline(matchingStartedAt, previewEnd);
  assertMatchingTime(matchingEnd, signal);
  if (!requiresWorker) {
    const { optimal, greedy } = computeMatch(input);
    return { optimal: priceSharedPickups(input, stopOf, optimal), greedy: priceSharedPickups(input, stopOf, greedy) };
  }

  const attempt = await solver.submit(tripId, problem, previewEnd, signal, matchingStartedAt);
  assertMatchingTime(matchingEnd, signal);
  if (!attempt.admitted) throw new TransientFailure("MATCHING_UNAVAILABLE", "Matching is busy or out of time. Retry the preview.");
  const solved = attempt.reply.result;
  if (solved.kind !== "optimal" || solved.method !== "highs" || solved.modelStatus !== 7 ||
      !Number.isFinite(solved.lowerBound) || solved.lowerBound <= solved.plan.totalCost - 1 ||
      solved.lowerBound > solved.plan.totalCost + 1e-7) {
    throw new TransientFailure("MATCHING_UNAVAILABLE", "Matching could not prove an optimal plan. Retry the preview.");
  }
  const costs = buildCostLookup(input);
  const optimal = priceSharedPickups(input, stopOf, {
    ...solved.plan,
    assignments: solved.plan.assignments.map(assignment => ({
      ...assignment,
      cost: costs.get(edgeKey(assignment.driverId, assignment.passengerId))!,
    })),
  });
  if (optimal.totalCost !== solved.plan.totalCost ||
      !isDeepStrictEqual(optimal.charges.map(({ driverId, stopId, cost }) => ({ driverId, stopId, cost })), solved.plan.charges)) {
    throw new Error("Solver charges disagree with the projected assignments.");
  }
  return { optimal, greedy: priceSharedPickups(input, stopOf, greedyMatch(input)) };
}

export async function computeAddressPreview(
  roster: AddressRoster,
  source: LegSource,
  /** Validated legs of the most recent compatible earlier preview, if any. */
  candidate: ReadonlyMap<string, Leg> | undefined,
  now: () => Date = () => new Date(),
): Promise<AddressPreviewComputation> {
  const deadline = source.match?.deadline ?? new PreviewDeadline();
  const required = requiredPairs(roster);
  const retained = new Set(retentionPairs(roster).map((p) => legKey(p.from.id, p.to.id)));

  // Carry over only what this roster still retains, with original observation times.
  const legs = new Map<string, Leg>();
  for (const [key, leg] of candidate ?? []) {
    if (retained.has(key)) legs.set(key, { ...leg, origin: leg.origin ?? (leg.source === "provider" ? "trip" : "local") });
  }

  // Classify every REQUIRED leg: carried (reused or local), local now, or to fetch.
  const toFetch: DirectedPair[] = [];
  for (const pair of required) {
    const key = legKey(pair.from.id, pair.to.id);
    const carried = legs.get(key);
    if (carried) continue;
    const local = resolveIdentical(pair);
    if (local) legs.set(key, { ...local, origin: "local" });
    else toFetch.push(pair);
  }

  const matrix = source.provider === "geoapify" && source.baselineKnown
    ? planMatrix(required, required.filter(({ from, to }) =>
      !source.baselineKnown!.has(legKey(from.id, to.id)) && !identicalCoordinates(from, to)), toFetch, roster.venue)
    : undefined;
  // Never fetch to fill a dormant driver's row: only REQUIRED legs reach here.
  if (toFetch.length > 0) {
    const adapter = source.adapter();
    const requested = matrix?.pairs ?? toFetch;
    const batchTimes = new Map<number, string>();
    const cells = validateCells(await adapter.fetchLegs(requested, {
      venueId: roster.venue.id,
      signal: source.signal,
      batches: matrix?.batches,
      onBatch: (observations, observedAt) => {
        const batch = observations.map(({ index, seconds }) => {
          batchTimes.set(index, observedAt);
          const pair = requested[index];
          const leg: Leg = { from: pair.from.id, to: pair.to.id, seconds, observedAt, source: "provider", origin: "fetched" };
          const key = legKey(leg.from, leg.to);
          if (!legs.has(key)) source.settled?.set(key, leg);
          return { pair, leg };
        });
        source.recordBatch?.(batch);
      },
    }), requested.length);
    const observedAt = now().toISOString();
    requested.forEach((pair, index) => {
      const key = legKey(pair.from.id, pair.to.id);
      if (legs.has(key)) return;
      legs.set(key, {
        from: pair.from.id,
        to: pair.to.id,
        seconds: cells[index],
        source: "provider",
        origin: "fetched",
        observedAt: batchTimes.get(index) ?? observedAt,
      });
    });
  }

  const evidence = buildEvidence(roster, source.policyId, legs);
  const signal = source.match?.signal ?? source.signal ?? deadline.signal;
  const matchingStartedAt = performance.now();
  const previewEnd = matchingStartedAt + deadline.remaining();
  const matchingEnd = matchingDeadline(matchingStartedAt, previewEnd);
  assertMatchingTime(matchingEnd, signal);
  const { input, stats } = projectCoordinateAddressMatchInput(roster, legs);
  addressCounters.negativeDetourClamped += stats.clampedNegative;
  const computed = await matchSharedPickups(roster, input, {
    tripId: source.match?.tripId ?? roster.venue.id, signal, previewEnd, matchingStartedAt,
  });
  assertMatchingTime(matchingEnd, signal);
  const matcherMs = performance.now() - matchingStartedAt;
  const requiredLegs = required.map((pair) => legs.get(legKey(pair.from.id, pair.to.id))!);
  const summary = buildDetailedSummary(source.provider, source.policyId, requiredLegs, matrix?.prediction.requests ?? []);
  return {
    algorithmVersion: addressAlgorithmId(source.policyId),
    optimal: computed.optimal,
    greedy: computed.greedy,
    evidence,
    summary,
    fetchedCells: toFetch.length,
    matrix: matrix?.prediction,
    matcherMs,
  };
}
