// Preview publication (docs/ARCHITECTURE.md section 6 "Preview publication").
// Read a consistent snapshot at version v; reuse an existing immutable preview
// for (trip, v, algorithm) or compute outside locks, then lock the trip, recheck
// the version, and publish (or return the concurrently-published) immutable
// preview. Preview has no idempotency key; its natural cache key is the unique
// (trip_id, base_version, algorithm_version, selection_key) constraint. Preview never changes
// the trip version or status.

import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { StoredDataError, TerminalBusinessError, TransientFailure } from "../contracts/errors.ts";
import { recordPreview } from "./preview-telemetry.ts";
import { normalizePlanEdit, normalizePlanParticipantRequest, normalizePlanVersion, normalizeUuid,
  type PlanEdit, type PlanExclusions, type PlanParticipantChange, type PlanParticipantSelection } from "../contracts/index.ts";
import { classifyUnkeyedFailure } from "../db/classify.ts";
import { assertDataset } from "../db/dataset.ts";
import { datasetLock } from "../db/local-target.ts";
import { PreviewDeadline } from "../db/deadline.ts";
import { acquireRouting, notifyPublished, observeVersion, retainForLookup, retainForPublication, stale } from "./routing-permit.ts";
import { legKey, requiredPairs, retentionPairs } from "../matching/address.ts";
import { priceSharedPickups, sharedPickupStops } from "../matching/shared-pickup/plan.ts";
import { editAssignments, PlanEditError, priceAssignments } from "../matching/edit-plan.ts";
import { withTransaction } from "../db/transaction.ts";
import { addressProvider } from "../locations/config.ts";
import {
  ALGORITHM_VERSION,
  type MatchingResult,
  type Roster,
  computeMatch,
  greedyMatch,
  projectMatchInput,
} from "../matching/index.ts";
import type { AddressPoint, AddressRoster } from "../matching/address.ts";
import type { ProviderName } from "../locations/snapshot.ts";
import type { Leg } from "../matching/address.ts";
import { AddressEvidenceError } from "../matching/address.ts";
import {
  canShareTravelTimes,
  RoutingResultError,
  RoutingUnavailable,
  routingAdapterFor,
  routingPolicyFor,
} from "../routing/index.ts";
import {
  addressAlgorithmId, coordinateAlgorithmId, isSharedPickupAlgorithm, priorAddressAlgorithmId, roundedIdAlgorithmId, EVIDENCE_SCHEMA, ID_EVIDENCE_SCHEMA, LEGACY_SCHEMA,
  parseSummary,
  validateCandidate,
  type EstimateSummary,
} from "./address-evidence.ts";
import { addressCounters } from "./address-metrics.ts";
import { addressAttribution } from "../locations/attribution.ts";
import { toAddressRoster, tripProvider, venueOf } from "./address-roster.ts";
import { assertChargeStops, assertResultMatchesRoster, readPreviewResult, type PreviewPlan, type RosterFacts } from "./preview-integrity.ts";
import { readPlanInput, readZoneRoster } from "./plan-input.ts";
import { computeAddressPreview, matchSharedPickups, type AddressPreviewComputation } from "./address-preview.ts";
import { assertPlanExclusions, filterPlanInput, hasPlanExclusions, readPlanExclusions } from "./plan-exclusions.ts";
import * as repo from "./repository.ts";
import { hasWorkspaceSession } from "../workspaces/service.ts";
import {
  isCoordinateCopy, missingTravelPairs, persistTravelBatch, readDatasetGeneration, readTravelTimes,
  expandTripObservations, settledCoordinateObservations, travelTimeMaxAgeDays, travelTimeWriteBudgetMs, type TravelTimeWriteScope,
} from "./travel-times.ts";

/**
 * The preview identifier a trip's mode expects. Zone trips keep the solver
 * identifier. Address trips add the evidence schema and the routing policy of
 * the provider the trip is pinned to by its venue, so a changed policy starts
 * a new preview history. Reading it is local: it needs no provider call.
 */
export function expectedAlgorithm(trip: repo.TripRow): string {
  if (trip.location_mode === "zone") return ALGORITHM_VERSION;
  return addressAlgorithmId(routingPolicyFor(tripProvider(trip)));
}

// Test-only barrier for the preview stale window (C-13). The W4 concurrency
// suite installs a one-shot hook that commits a roster mutation between the read
// snapshot and the publication lock, then clears it. Production never sets it.
let publishBarrier: () => Promise<void> = () => Promise.resolve();
export function __setPublishBarrier(hook: () => Promise<void>): () => void {
  publishBarrier = hook;
  return () => { publishBarrier = () => Promise.resolve(); };
}

export interface PreviewResponse {
  httpStatus: number;
  body: {
    previewId: string;
    baseVersion: number;
    algorithmVersion: string;
    optimal: PreviewPlan;
    greedy: PreviewPlan;
    manual?: true;
    reopened?: true;
    exclusions?: PlanExclusions;
    /** Address previews only: costs are in `costUnit` and `estimate` describes how they were observed. */
    locationMode?: "address";
    costUnit?: "detour_seconds";
    estimate?: EstimateSummary;
    attribution?: string;
  };
}

/** What a stored row is checked against before it is served: the roster at its version, and the trip's routing. */
interface ResponseContext {
  facts: RosterFacts;
  stopOf?: ReadonlyMap<string, string>;
  /** Present for an address trip: its pinned provider and the CURRENT routing policy for it. */
  address?: { provider: ProviderName; policyId: string; attribution: string; owner: boolean };
}

async function addressResponseContext(client: PoolClient, trip: repo.TripRow, secret?: string) {
  if (trip.location_mode !== "address") return undefined;
  const { provider, attribution } = venueOf(trip);
  const sources = await repo.listParticipantAttributions(client, trip.id);
  return { provider, attribution: addressAttribution(provider, [attribution, ...sources]).map(({ text, prefix }) => (prefix ?? "") + text).join(" · "),
    policyId: routingPolicyFor(provider),
    owner: await hasWorkspaceSession(client, trip.workspace_id, secret) };
}

const pickupCoordinates = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);

async function responseContext(
  client: PoolClient, trip: repo.TripRow, algorithm: string, secret?: string,
): Promise<ResponseContext> {
  const shared = isSharedPickupAlgorithm(algorithm);
  const facts = await repo.listParticipantFacts(client, trip.id, shared);
  const address = await addressResponseContext(client, trip, secret);
  if (!shared) return { facts, address };

  const passengers = facts.passengers.filter(row => row.active).map(({ id, active, coordinates }) => {
    const parsed = pickupCoordinates.safeParse(coordinates);
    if (!parsed.success) throw new StoredDataError("An active pickup has invalid stored coordinates.");
    const [lon, lat] = parsed.data;
    return { id, active, location: { lon, lat } };
  });
  return { facts, address, stopOf: sharedPickupStops(passengers).stopOf };
}

/**
 * Build the response for a stored or freshly published row. Nothing is echoed
 * raw: the results are copied field by field, must describe THIS trip's roster,
 * and an address row's summary must agree with its own row and the applicable
 * policy. Anything inconsistent is a server-side StoredDataError (HTTP 500).
 */
function toResponse(preview: repo.PreviewRow, context: ResponseContext, manual = false): PreviewResponse {
  const shared = isSharedPickupAlgorithm(preview.algorithm_version);
  const optimal = readPreviewResult(preview.optimal_result, shared);
  const greedy = readPreviewResult(preview.greedy_result, shared);
  assertResultMatchesRoster(optimal, context.facts, "optimal");
  assertResultMatchesRoster(greedy, context.facts, "greedy");
  const exclusions = readPlanExclusions(preview.optimal_result);
  if (hasPlanExclusions(exclusions)) {
    assertPlanExclusions(exclusions, context.facts, optimal.assignments);
    assertPlanExclusions(exclusions, context.facts, greedy.assignments);
  }
  for (const plan of [optimal, greedy]) {
    if ("charges" in plan) {
      if (!context.stopOf) throw new StoredDataError("A shared-pickup preview has no roster stops.");
      assertChargeStops(plan.charges, context.stopOf);
    }
  }
  const body: PreviewResponse["body"] = {
    previewId: preview.id,
    baseVersion: preview.base_version,
    algorithmVersion: preview.algorithm_version,
    optimal,
    greedy,
  };
  if (manual) body.manual = true;
  if (hasPlanExclusions(exclusions)) body.exclusions = exclusions;
  if ((preview.cost_unit === "detour_seconds") !== (context.address !== undefined)) {
    throw new StoredDataError("A stored preview's cost unit disagrees with its trip's mode.");
  }
  if (preview.cost_unit === "detour_seconds" && context.address) {
    if (preview.routing_policy !== context.address.policyId) {
      throw new StoredDataError("A stored preview's routing policy is not the applicable one.");
    }
    // The summary and stop membership can be checked without private leg evidence.
    body.locationMode = "address";
    body.costUnit = "detour_seconds";
    body.attribution = context.address.attribution;
    const estimate = parseSummary(preview.summary, {
      routingPolicy: context.address.policyId,
      provider: context.address.provider,
      algorithmVersion: preview.algorithm_version,
    });
    if (context.address.owner) body.estimate = estimate;
  }
  return { httpStatus: 200, body };
}


/** Earlier releases' evidence schemas, each with the algorithm identifier that release wrote. */
const LEGACY_ALGORITHMS = new Map<string, (policyId: string) => string>([
  ["address-evidence-1", (policyId) => `${ALGORITHM_VERSION}+address-evidence-1+${policyId}`],
]);

/**
 * Offer the most recent compatible earlier preview's legs for reuse. A candidate
 * that fails validation is DISCARDED WHOLE: counted once as an invariant
 * failure, none of its legs are reused, older rows are not tried, and the
 * attempt takes the ordinary cold path. Only a stored-evidence problem is
 * swallowed here; a database failure keeps its normal classification.
 */
async function readReuseCandidate(
  client: PoolClient,
  tripId: string,
  version: number,
  roster: AddressRoster,
  policyId: string,
  locationHistorySince: ReadonlyMap<string, number>,
): Promise<{ legs: Map<string, Leg> | null; coordinates: Map<string, Leg>; historicalPoints: AddressPoint[] }> {
  const row = await repo.findReuseCandidate(client, tripId, policyId, version, [
    addressAlgorithmId(policyId), coordinateAlgorithmId(policyId),
  ]);
  const history = await repo.listReplacedLocations(client, tripId, row?.baseVersion ?? 0);
  const historicalPoints = history.map(record => record.location);
  if (!row) return { legs: new Map(), coordinates: new Map(), historicalPoints };
  // A GENUINE legacy row is simply not a candidate: not a failure, and not a reason to reach for
  // an older row. "Genuine" means the known legacy schema AND that release's own algorithm
  // revision together; a self-declared tag alone proves nothing, so a typo, an unknown future
  // revision, or an old label on a current row is corruption and is counted.
  const schema = (row.evidence as { schema?: unknown } | null)?.schema;
  const legacy = typeof schema === "string" ? LEGACY_ALGORITHMS.get(schema)?.(policyId) : undefined;
  if (legacy !== undefined && row.algorithmVersion === legacy) return { legs: new Map(), coordinates: new Map(), historicalPoints };
  try {
    const compatible = schema === EVIDENCE_SCHEMA
      ? [addressAlgorithmId(policyId), coordinateAlgorithmId(policyId)]
      : schema === ID_EVIDENCE_SCHEMA ? [roundedIdAlgorithmId(policyId), priorAddressAlgorithmId(policyId)]
        : schema === LEGACY_SCHEMA ? [priorAddressAlgorithmId(policyId, LEGACY_SCHEMA)] : [];
    if (!compatible.includes(row.algorithmVersion)) {
      throw new AddressEvidenceError("The reuse candidate has an incompatible identifier.");
    }
    const { legs, observations } = validateCandidate(row.evidence, roster, policyId, {
      baseVersion: row.baseVersion, since: locationHistorySince, replacements: history,
    });
    for (const leg of observations.values()) leg.origin = leg.source === "provider" ? "trip" : "local";
    return { legs, coordinates: observations, historicalPoints };
  } catch (error) {
    if (!(error instanceof AddressEvidenceError)) throw error;
    addressCounters.reuseCandidateDiscarded += 1;
    // Counts and the preview ID only: never an address, coordinate or name.
    console.error(`Discarded a corrupt routing-evidence candidate (preview ${row.id}); rebuilding every leg.`);
    return { legs: null, coordinates: new Map(), historicalPoints: [] }; // corrupt evidence requires a cold rebuild
  }
}

/**
 * Publish or reuse a preview for the trip's current version. Throws
 * TerminalBusinessError(404) for an unknown trip and (409 STALE_VERSION) when
 * the trip version changed between the read and the publication lock.
 */
export async function publishPreview(
  pool: Pool,
  tripIdRaw: string,
  deadline = new PreviewDeadline(),
  workspaceSecret?: string,
): Promise<PreviewResponse> {
  try {
    return await deadline.wait(publishPreviewInner(pool, tripIdRaw, deadline, workspaceSecret));
  } catch (error) {
    throw classifyUnkeyedFailure(error);
  }
}

async function publishPreviewInner(
  pool: Pool,
  tripIdRaw: string,
  deadline: PreviewDeadline,
  workspaceSecret?: string,
  baseVersion?: number,
  requestedExclusions?: PlanExclusions,
): Promise<PreviewResponse> {
  const tripId = normalizeUuid(tripIdRaw);
  let releaseLookup: (() => void) | undefined;

  // Step 1: consistent read snapshot at version v; reuse an existing preview.
  const snapshot = await withTransaction(pool, "read", async (client) => {
    await client.query("SELECT pg_advisory_xact_lock_shared($1::int, $2::int)", [...datasetLock]);
    await assertDataset(client);
    const trip = await repo.readTrip(client, tripId);
    if (!trip) throw new TerminalBusinessError(404, "NOT_FOUND", "Trip not found.");
    if (baseVersion !== undefined && trip.version !== baseVersion) throw stale(trip.version);
    if (requestedExclusions && hasPlanExclusions(requestedExclusions)) {
      const facts = await repo.listParticipantFacts(client, tripId, false);
      if (requestedExclusions.driverIds.some(id => !facts.drivers.some(d => d.active && d.id === id)) ||
          requestedExclusions.passengerIds.some(id => !facts.passengers.some(p => p.active && p.id === id))) {
        throw new TerminalBusinessError(422, "INVALID_INPUT", "An excluded participant is no longer active in the trip.");
      }
    }
    const algorithm = expectedAlgorithm(trip);
    const provider = trip.location_mode === "address" ? tripProvider(trip) : undefined;
    const livePolicy = provider === "geoapify" ? routingPolicyFor(provider) : undefined;
    if (livePolicy) {
      deadline.remaining();
      releaseLookup = retainForLookup(tripId, trip.version, livePolicy);
    }
    const existing = await repo.findPreviewByKey(client, tripId, trip.version, algorithm);
    let roster: Roster | undefined;
    let addressRoster: AddressRoster | undefined;
    let candidate: Map<string, Leg> | null | undefined;
    let coordinates = new Map<string, Leg>();
    let baselineKnown: Set<string> | undefined;
    const workspaceLegs = new Map<string, Leg>();
    let travelScope: TravelTimeWriteScope | undefined;
    let historicalPoints: AddressPoint[] = [];
    let hit: ResponseContext | undefined;
    if (existing) {
      // A stored hit is judged against the roster at its version before it is served.
      hit = await responseContext(client, trip, existing.algorithm_version, workspaceSecret);
    } else {
      if (provider) {
        const [drivers, requests] = await Promise.all([
          repo.listDrivers(client, tripId),
          repo.listRequests(client, tripId),
        ]);
        addressRoster = toAddressRoster(trip, drivers, requests);
        const policyId = routingPolicyFor(provider);
        const locationHistorySince = new Map([
          ...drivers.map(row => [`driver:${row.id}`, row.location_history_since] as const),
          ...requests.map(row => [`passenger:${row.id}`, row.location_history_since] as const),
        ]);
        ({ legs: candidate, coordinates, historicalPoints } = await readReuseCandidate(
          client, tripId, trip.version, addressRoster, policyId, locationHistorySince,
        ));
        const required = requiredPairs(addressRoster);
        if (livePolicy) baselineKnown = new Set(candidate?.keys());
        if (candidate) candidate = expandTripObservations(retentionPairs(addressRoster), coordinates, candidate);

        const missing = missingTravelPairs(required, candidate ?? new Map());
        const maxAgeDays = travelTimeMaxAgeDays();
        if (missing.length && maxAgeDays > 0 && trip.workspace_id && workspaceSecret &&
            canShareTravelTimes(provider) && await hasWorkspaceSession(client, trip.workspace_id, workspaceSecret)) {
          travelScope = { workspaceId: trip.workspace_id, secret: workspaceSecret, tripId,
            policyId, maxAgeDays, generation: await readDatasetGeneration(client) };
          if (candidate) await readTravelTimes(client, travelScope, missing, workspaceLegs);
        }
      } else {
        roster = await readZoneRoster(client, tripId);
      }
    }
    return { version: trip.version, algorithm, existing, hit, roster, addressRoster, provider, livePolicy, candidate, coordinates, baselineKnown, workspaceLegs, travelScope, historicalPoints };
  }, deadline).catch(error => {
    releaseLookup?.();
    throw error;
  });

  const { addressRoster, version, livePolicy, travelScope } = snapshot;
  const candidate = snapshot.candidate ?? new Map<string, Leg>();
  const needsLive = livePolicy !== undefined && addressRoster &&
    missingTravelPairs(requiredPairs(addressRoster), candidate)
      .some(({ from, to }) => !snapshot.workspaceLegs.has(legKey(from.id, to.id)));
  let holder: Awaited<ReturnType<typeof acquireRouting>>;
  let covered: ReturnType<typeof retainForPublication> | undefined;
  const observations: Parameters<typeof persistTravelBatch>[2][number][] = [];
  try {
    const immediate = observeVersion(tripId, version, needsLive || snapshot.candidate === null ? undefined : livePolicy)
      ?? new Map<string, Leg>();
    if (snapshot.existing) {
      if (livePolicy) notifyPublished(tripId, version, livePolicy);
      recordPreview({ cacheHit: true, matcherMs: null });
      return toResponse(snapshot.existing, snapshot.hit!);
    }

    if (needsLive) holder = await acquireRouting(tripId, version, livePolicy, deadline);
    else if (livePolicy) covered = retainForPublication(tripId, version, livePolicy, immediate);

    if (covered?.routing) await covered.waitForRouting(deadline);
    if (livePolicy && (needsLive || covered?.routing || covered?.published)) {
      // The first snapshot may predate a peer's publication or a roster edit.
      const winner = await withTransaction(pool, "read", async (client) => {
        await client.query("SELECT pg_advisory_xact_lock_shared($1::int, $2::int)", [...datasetLock]);
        await assertDataset(client);
        const trip = await repo.readTrip(client, tripId);
        if (!trip) throw new TerminalBusinessError(404, "NOT_FOUND", "Trip not found.");
        if (trip.version !== version) throw stale(trip.version);
        const row = await repo.findPreviewByKey(client, tripId, version, snapshot.algorithm);
        if (row) return toResponse(row, await responseContext(client, trip, row.algorithm_version, workspaceSecret));
      }, deadline);
      if (winner) {
        notifyPublished(tripId, version, livePolicy);
        recordPreview({ cacheHit: true, matcherMs: null });
        return winner;
      }
      if (needsLive && !holder) throw new StoredDataError("A published preview disappeared before it could be read.");
    }
    if (covered?.routing) {
      for (const [key, leg] of covered.routing.settled) immediate.set(key, leg);
    }
    const settled = holder?.settled ?? immediate;
    if (settled.size && addressRoster) {
      if (snapshot.candidate === null) {
        settled.clear(); // a corrupt reuse candidate requires a fully cold attempt
      } else {
        const retainedPairs = retentionPairs(addressRoster);
        const retained = new Set(retainedPairs.map(({ from, to }) => legKey(from.id, to.id)));
        for (const [key, leg] of settled) {
          if (retained.has(key) && !isCoordinateCopy(leg)) snapshot.baselineKnown?.add(key);
        }
        const observations = settledCoordinateObservations(addressRoster, settled, snapshot.historicalPoints, snapshot.coordinates);
        const merged = expandTripObservations(retainedPairs, observations, settled);
        settled.clear();
        for (const [key, leg] of merged) {
          if (candidate.has(key) || !retained.has(key)) continue;
          settled.set(key, leg);
          candidate.set(key, leg);
        }
      }
    }
    // A workspace estimate fills a hole only after all trip-local legs,
    // including a confirmed no-route carried through handoff, are merged.
    for (const [key, leg] of snapshot.workspaceLegs) {
      if (!candidate.has(key)) candidate.set(key, leg);
    }
    const controller = holder?.controller;
    const routingSignal = controller ? AbortSignal.any([
      controller.signal, deadline.signal, AbortSignal.timeout(Math.max(1, deadline.remaining() - 100)),
    ]) : deadline.signal;
    controller?.signal.throwIfAborted();
    deadline.remaining();
    let matcherMs: number;
    let computation: { algorithmVersion: string; optimal: MatchingResult; greedy: MatchingResult };
    let addressResult: AddressPreviewComputation | undefined;
    if (snapshot.addressRoster) {
      const provider = snapshot.provider!;
      try {
        addressResult = await computeAddressPreview(
          snapshot.addressRoster,
          {
            provider,
            match: { tripId, deadline, signal: routingSignal },
            signal: routingSignal,
            settled: holder?.settled,
            baselineKnown: snapshot.baselineKnown,
            recordBatch: travelScope ? batch => { observations.push(...batch); } : undefined,
            policyId: routingPolicyFor(provider),
            // Built lazily: a rematch that needs no new observation never touches routing,
            // so it still publishes while routing is unavailable.
            adapter: () => {
              if (addressProvider() !== provider) {
                throw new RoutingUnavailable("This trip's address provider is not available, so new driving times cannot be fetched.");
              }
              return routingAdapterFor(provider);
            },
          },
          candidate,
        );
      } catch (error) {
        controller?.signal.throwIfAborted();
        if (routingSignal.aborted) throw new TransientFailure("ROUTING_UNAVAILABLE", "The driving-time request timed out.");
        // An outage or a malformed matrix is a retryable availability failure that publishes nothing.
        if (error instanceof RoutingUnavailable || error instanceof RoutingResultError) {
          const retry = error instanceof RoutingUnavailable ? error.retryAfterSeconds : undefined;
          throw new TransientFailure("ROUTING_UNAVAILABLE", error.message, error, retry);
        }
        throw error;
      }
      computation = addressResult;
      matcherMs = addressResult.matcherMs;
    } else {
      const start = performance.now();
      computation = computeMatch(projectMatchInput(snapshot.roster!));
      matcherMs = performance.now() - start;
    }
    controller?.signal.throwIfAborted();
    deadline.remaining();
    recordPreview({ cacheHit: false, matcherMs: Number(matcherMs.toFixed(3)), matrix: addressResult?.matrix });
    if (computation.algorithmVersion !== snapshot.algorithm) {
      // The computed identifier and the key looked up under the lock must agree.
      throw new Error("Computed preview identifier does not match the trip's expected identifier.");
    }

    // Test-only barrier (C-13). Fires in the stale window AFTER the read snapshot
    // and compute, BEFORE the publication lock, so a test can commit a roster
    // mutation here and prove the version recheck below rejects and inserts no
    // stale row. Never set by production code.
    await deadline.wait(publishBarrier());
    controller?.signal.throwIfAborted();

    // Step 3-4: lock the trip, recheck the version, then publish or reuse.
    const published = await withTransaction(pool, "write", async (client) => {
      await client.query("SELECT pg_advisory_xact_lock_shared($1::int, $2::int)", [...datasetLock]);
      await assertDataset(client);
      const trip = await repo.lockTrip(client, tripId);
      if (!trip) throw new TerminalBusinessError(404, "NOT_FOUND", "Trip not found.");
      if (trip.version !== snapshot.version) {
        // The input changed while computing; do not publish a stale result.
        throw new TerminalBusinessError(
          409,
          "STALE_VERSION",
          "The trip changed during preview computation; refresh and retry.",
          { currentVersion: trip.version },
        );
      }
      if (expectedAlgorithm(trip) !== snapshot.algorithm) {
        throw new TerminalBusinessError(409, "ALGORITHM_CHANGED", "The routing policy changed. Retry the preview.");
      }
      // Recheck the unique key: another request may have published concurrently.
      const concurrent = await repo.findPreviewByKey(client, tripId, trip.version, snapshot.algorithm);
      const preview = concurrent ?? (await repo.insertPreview(client, {
        tripId,
        baseVersion: trip.version,
        algorithmVersion: computation.algorithmVersion,
        optimalResult: computation.optimal,
        greedyResult: computation.greedy,
        address: addressResult && {
          routingPolicy: addressResult.evidence.policy,
          summary: addressResult.summary,
          evidence: addressResult.evidence,
        },
      }));
      // Whether inserted just now or published by a concurrent request, the row is checked the
      // same way before it is returned.
      return toResponse(preview, await responseContext(client, trip, preview.algorithm_version, workspaceSecret));
    }, deadline);
    if (livePolicy) notifyPublished(tripId, version, livePolicy);
    return published;
  } finally {
    covered?.release();
    holder?.release();
    releaseLookup?.();
    // Optional SQL follows publication (or failure), including releasing the
    // routing permit. Keep healthy writes visible to the next sequential
    // request while leaving the chosen outcome enough time to be returned.
    if (travelScope && observations.length && deadline.hasTime(travelTimeWriteBudgetMs + 300)) {
      await persistTravelBatch(pool, travelScope, observations);
    }
  }
}

/** Publish an edit as a new immutable preview. The saved plan changes only on commit. */
export async function publishPlanEdit(
  pool: Pool, tripIdRaw: string, rawBody: unknown, deadline = new PreviewDeadline(), workspaceSecret?: string,
): Promise<PreviewResponse> {
  try {
    const tripId = normalizeUuid(tripIdRaw);
    const edit = normalizePlanEdit(rawBody);
    return await deadline.wait(writePlanEdit(pool, tripId, edit, deadline, workspaceSecret));
  } catch (error) {
    throw classifyUnkeyedFailure(error);
  }
}

function writePlanEdit(pool: Pool, tripId: string, edit: PlanEdit, deadline: PreviewDeadline, workspaceSecret?: string) {
  return withTransaction(pool, "write", async client => {
    await client.query("SELECT pg_advisory_xact_lock_shared($1::int, $2::int)", [...datasetLock]);
    await assertDataset(client);
    const trip = await repo.lockTrip(client, tripId);
    if (!trip) throw new TerminalBusinessError(404, "NOT_FOUND", "Trip not found.");
    const { source, algorithm } = await readEditablePreview(client, trip, edit.baseVersion, edit.previewId);
    const context = await responseContext(client, trip, algorithm, workspaceSecret);
    const previous = readPreviewResult(source.optimal_result, isSharedPickupAlgorithm(source.algorithm_version));
    assertResultMatchesRoster(previous, context.facts, "source plan");
    const exclusions = readPlanExclusions(source.optimal_result);
    assertPlanExclusions(exclusions, context.facts, previous.assignments);
    if (exclusions.passengerIds.includes(edit.passengerId) || (edit.driverId && exclusions.driverIds.includes(edit.driverId))) {
      throw new TerminalBusinessError(422, "INVALID_INPUT", "Include this participant before changing their assignment.");
    }

    const { input, address } = await readPlanInput(client, trip, source);
    let result: MatchingResult;
    try {
      result = editAssignments(input, previous, edit.passengerId, edit.driverId);
    } catch (error) {
      if (error instanceof PlanEditError) throw new TerminalBusinessError(422, "INVALID_INPUT", error.message);
      throw error;
    }
    const selectionKey = createHash("sha256")
      .update(JSON.stringify([source.id, result.assignments.map(({ passengerId, driverId }) => [passengerId, driverId])]))
      .digest("hex");
    const existing = await repo.findPreviewByKey(client, tripId, trip.version, algorithm, selectionKey);
    const preview = existing ?? await repo.insertPreview(client, {
      tripId, baseVersion: trip.version, algorithmVersion: algorithm, selectionKey,
      optimalResult: { ...(context.stopOf ? priceSharedPickups(input, context.stopOf, result) : result), exclusions },
      greedyResult: source.greedy_result,
      address,
    });
    return toResponse(preview, context, true);
  }, deadline);
}

async function readEditablePreview(client: PoolClient, trip: repo.TripRow, baseVersion: number, previewId: string) {
  if (trip.version !== baseVersion) throw stale(trip.version);
  const source = await repo.findPreviewById(client, trip.id, previewId);
  if (!source) throw new TerminalBusinessError(404, "NOT_FOUND", "Plan preview not found in this trip.");
  if (source.base_version !== trip.version || source.id === trip.committed_preview_id) {
    throw new TerminalBusinessError(409, "STALE_VERSION", "Generate a new preview before changing assignments.", { currentVersion: trip.version });
  }
  const algorithm = expectedAlgorithm(trip);
  if (source.algorithm_version !== algorithm) {
    throw new TerminalBusinessError(409, "ALGORITHM_CHANGED", "Create a fresh preview before editing this plan.");
  }
  return { source, algorithm };
}

export async function publishPlanParticipantChange(
  pool: Pool, tripIdRaw: string, rawBody: unknown, deadline = new PreviewDeadline(), workspaceSecret?: string,
): Promise<PreviewResponse> {
  try {
    const tripId = normalizeUuid(tripIdRaw);
    const request = normalizePlanParticipantRequest(rawBody);
    if ("exclusions" in request) {
      const { baseVersion, exclusions } = request;
      const quote = await deadline.wait(publishPreviewInner(pool, tripId, deadline, workspaceSecret, baseVersion, exclusions));
      if (!hasPlanExclusions(exclusions)) return quote;
      return await deadline.wait(rematchPlanParticipants(pool, tripId, {
        ...request, previewId: quote.body.previewId,
      }, deadline, workspaceSecret));
    }
    return await deadline.wait(rematchPlanParticipants(pool, tripId, request, deadline, workspaceSecret));
  } catch (error) {
    throw classifyUnkeyedFailure(error);
  }
}

async function rematchPlanParticipants(pool: Pool, tripId: string,
  change: PlanParticipantChange | (PlanParticipantSelection & { previewId: string }), deadline: PreviewDeadline, secret?: string,
) {
  const { baseVersion, previewId } = change;
  const snapshot = await withTransaction(pool, "read", async client => {
    await client.query("SELECT pg_advisory_xact_lock_shared($1::int, $2::int)", [...datasetLock]);
    await assertDataset(client);
    const trip = await repo.readTrip(client, tripId);
    if (!trip) throw new TerminalBusinessError(404, "NOT_FOUND", "Trip not found.");
    const { source, algorithm } = await readEditablePreview(client, trip, baseVersion, previewId);
    const context = await responseContext(client, trip, algorithm, secret);
    const before = readPlanExclusions(source.optimal_result);
    const previous = readPreviewResult(source.optimal_result, isSharedPickupAlgorithm(algorithm));
    assertResultMatchesRoster(previous, context.facts, "source plan");
    assertPlanExclusions(before, context.facts, previous.assignments);
    let exclusions: PlanExclusions;
    if ("exclusions" in change) {
      exclusions = change.exclusions;
    } else {
      const { role, participantId, excluded } = change;
      const participants = role === "driver" ? context.facts.drivers : context.facts.passengers;
      if (!participants.some(p => p.active && p.id === participantId)) {
        throw new TerminalBusinessError(422, "INVALID_INPUT", "This participant is no longer active in the trip.");
      }
      const key = role === "driver" ? "driverIds" : "passengerIds";
      if (before[key].includes(participantId) === excluded) {
        return { hit: toResponse(source, context, source.manually_edited) } as const;
      }
      const ids = new Set(before[key]);
      if (excluded) ids.add(participantId);
      else ids.delete(participantId);
      exclusions = { ...before, [key]: [...ids].sort() };
    }
    const selectionKey = createHash("sha256").update(JSON.stringify(["participants", source.id, exclusions.driverIds, exclusions.passengerIds])).digest("hex");
    const existing = await repo.findPreviewByKey(client, tripId, baseVersion, algorithm, selectionKey);
    if (existing) return { hit: toResponse(existing, context, true) } as const;
    return { algorithm, selectionKey, exclusions, stopOf: context.stopOf, ...await readPlanInput(client, trip, source) };
  }, deadline);
  if (snapshot.hit) return snapshot.hit;

  const { algorithm, selectionKey, exclusions, stopOf, input, address } = snapshot;
  const filtered = filterPlanInput(input, exclusions);
  const matchingStartedAt = performance.now();
  const previewEnd = matchingStartedAt + deadline.remaining();
  // The worker's stop membership comes from the filtered passenger roster as well as the edge list.
  const computed = address ? await matchSharedPickups({
    ...address.roster,
    passengers: address.roster.passengers.filter(p => !exclusions.passengerIds.includes(p.id)),
  }, filtered, { tripId, signal: deadline.signal, previewEnd, matchingStartedAt }) : computeMatch(filtered);
  function fullPlan(plan: MatchingResult) {
    const full = priceAssignments(input, plan.assignments);
    return stopOf ? priceSharedPickups(input, stopOf, full) : full;
  }
  const optimal = fullPlan(computed.optimal);
  const greedy = fullPlan(computed.greedy);

  return withTransaction(pool, "write", async client => {
    await client.query("SELECT pg_advisory_xact_lock_shared($1::int, $2::int)", [...datasetLock]);
    await assertDataset(client);
    const trip = await repo.lockTrip(client, tripId);
    if (!trip) throw new TerminalBusinessError(404, "NOT_FOUND", "Trip not found.");
    if (trip.version !== baseVersion) throw stale(trip.version);
    if (expectedAlgorithm(trip) !== algorithm) {
      throw new TerminalBusinessError(409, "ALGORITHM_CHANGED", "Create a fresh preview before changing participants.");
    }
    const existing = await repo.findPreviewByKey(client, tripId, baseVersion, algorithm, selectionKey);
    const preview = existing ?? await repo.insertPreview(client, {
      tripId, baseVersion, algorithmVersion: algorithm, selectionKey, optimalResult: { ...optimal, exclusions }, greedyResult: greedy, address,
    });
    return toResponse(preview, await responseContext(client, trip, algorithm, secret), true);
  }, deadline);
}

/** Open the committed pairs in a new, editable preview at the current trip version. */
export async function publishSavedPlanPreview(
  pool: Pool, tripIdRaw: string, rawBody: unknown, deadline = new PreviewDeadline(), workspaceSecret?: string,
): Promise<PreviewResponse> {
  try {
    const tripId = normalizeUuid(tripIdRaw);
    const { baseVersion } = normalizePlanVersion(rawBody);
    const first = await deadline.wait(writeSavedPlanPreview(pool, tripId, baseVersion, deadline, workspaceSecret));
    if (first) return first;

    // A historical address algorithm needs a current quote. The automatic
    // publisher obtains it, but the saved pairs still determine the draft.
    await deadline.wait(publishPreviewInner(pool, tripId, deadline, workspaceSecret, baseVersion));
    const result = await deadline.wait(writeSavedPlanPreview(pool, tripId, baseVersion, deadline, workspaceSecret));
    if (!result) throw new StoredDataError("The current quote disappeared while opening the saved plan.");
    return result;
  } catch (error) {
    throw classifyUnkeyedFailure(error);
  }
}

function writeSavedPlanPreview(pool: Pool, tripId: string, baseVersion: number, deadline: PreviewDeadline, workspaceSecret?: string) {
  return withTransaction(pool, "write", async client => {
    await client.query("SELECT pg_advisory_xact_lock_shared($1::int, $2::int)", [...datasetLock]);
    await assertDataset(client);
    const trip = await repo.lockTrip(client, tripId);
    if (!trip) throw new TerminalBusinessError(404, "NOT_FOUND", "Trip not found.");
    if (trip.version !== baseVersion) throw stale(trip.version);
    if (trip.status !== "assigned" || !trip.committed_preview_id) {
      throw new TerminalBusinessError(409, "STALE_VERSION", "There is no saved plan to open. Generate a preview first.", { currentVersion: trip.version });
    }
    const source = await repo.findPreviewById(client, tripId, trip.committed_preview_id);
    if (!source || source.base_version + 1 !== baseVersion) throw new StoredDataError("The saved plan has no matching preview.");
    const algorithm = expectedAlgorithm(trip);
    const selectionKey = createHash("sha256").update(JSON.stringify(["reopen-saved", source.id])).digest("hex");
    const existing = await repo.findPreviewByKey(client, tripId, baseVersion, algorithm, selectionKey);
    const context = await responseContext(client, trip, algorithm, workspaceSecret);
    if (existing) {
      const response = toResponse(existing, context, source.manually_edited);
      response.body.reopened = true;
      return response;
    }

    const quote = trip.location_mode === "address" && source.algorithm_version !== algorithm
      ? await repo.findPreviewByKey(client, tripId, baseVersion, algorithm) : source;
    if (!quote) return undefined;
    const previous = readPreviewResult(source.optimal_result, isSharedPickupAlgorithm(source.algorithm_version));
    assertResultMatchesRoster(previous, context.facts, "saved plan");
    const exclusions = readPlanExclusions(source.optimal_result);
    assertPlanExclusions(exclusions, context.facts, previous.assignments);
    const { input, address } = await readPlanInput(client, trip, quote);
    let result: MatchingResult;
    try {
      result = priceAssignments(input, previous.assignments);
    } catch (error) {
      if (error instanceof PlanEditError) {
        throw new TerminalBusinessError(422, "INVALID_INPUT", "A saved pickup is ineligible with the current costs. Generate a new preview to rematch.");
      }
      throw error;
    }
    const plan = context.stopOf ? priceSharedPickups(input, context.stopOf, result) : result;
    let greedy = quote.greedy_result;
    if (quote !== source && hasPlanExclusions(exclusions)) {
      const replacement = priceAssignments(input, greedyMatch(filterPlanInput(input, exclusions)).assignments);
      greedy = context.stopOf ? priceSharedPickups(input, context.stopOf, replacement) : replacement;
    }
    const reopened = await repo.insertPreview(client, {
      tripId, baseVersion, algorithmVersion: algorithm, selectionKey,
      optimalResult: { ...plan, manuallyEdited: source.manually_edited, exclusions },
      greedyResult: greedy, address,
    });
    const response = toResponse(reopened, context, source.manually_edited);
    response.body.reopened = true;
    return response;
  }, deadline);
}
