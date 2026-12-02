// Matching commit (docs/ARCHITECTURE.md section 6 "Matching commit"). Commit a
// stored preview by id through the shared keyed-mutation helper. There is NO
// optimizer invocation here: the reviewed result is re-validated for
// feasibility against the current roster, then copied. Automatic plans derive
// their optimality from server computation at the unchanged input version.

import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { Pool } from "pg";
import { TerminalBusinessError } from "../contracts/errors.ts";
import { normalizeCommit, normalizeUuid } from "../contracts/index.ts";
import { assertFeasible } from "../matching/index.ts";
import { groupSharedPickups, priceSharedPickups } from "../matching/shared-pickup/plan.ts";
import { routingPolicyFor } from "../routing/index.ts";
import { isSharedPickupAlgorithm, priorAddressAlgorithmId, LEGACY_SCHEMA } from "./address-evidence.ts";
import { tripProvider } from "./address-roster.ts";
import { type AppliedResult, type MutationResponse, runKeyedMutation } from "./mutation.ts";
import { expectedAlgorithm } from "./preview.ts";
import { readPlanInput } from "./plan-input.ts";
import { assertPlanExclusions, hasPlanExclusions, readPlanExclusions } from "./plan-exclusions.ts";
import { readPreviewResult } from "./preview-integrity.ts";
import * as repo from "./repository.ts";

// Test-only sensitivity mutant (C-01). When disabled, the stale-version guard
// below is skipped, letting two commits at one input version both apply. The
// W4 concurrency suite flips this on to prove C-01 detects the double
// commitment, then restores the guard and asserts the normal path passes. It is
// never toggled by production code; the symbol is prefixed `__` like the other
// test seams (`__setFaultHook`, `__setTransactionCommitFaultHook`).
let commitVersionGuardEnabled = true;
export function __setCommitVersionGuardEnabled(enabled: boolean): void {
  commitVersionGuardEnabled = enabled;
}

const requestId = () => randomUUID();

export function commitPreview(
  pool: Pool,
  tripIdRaw: string,
  requestKey: string,
  rawBody: unknown,
): Promise<MutationResponse> {
  const tripId = normalizeUuid(tripIdRaw);
  const key = normalizeUuid(requestKey);
  const body = normalizeCommit(rawBody);
  return runKeyedMutation({
    pool,
    request: {
      requestKey: key,
      method: "POST",
      canonicalRoute: `/api/trips/${tripId}/match/commit`,
      normalizedBody: body,
    },
    lockTrip: (client) => lockTripOr404(client, tripId),
    work: async ({ client, locked: trip }): Promise<AppliedResult> => {
      // Fetch the immutable preview belonging to this trip.
      const preview = await repo.findPreviewById(client, tripId, body.previewId);
      if (!preview) {
        throw new TerminalBusinessError(404, "NOT_FOUND", "Preview not found in this trip.");
      }
      // A superseded algorithm cannot commit (old success receipts still replay).
      // The expected identifier depends on the trip's mode and provider policy.
      const algorithm = expectedAlgorithm(trip);
      const legacy = trip.location_mode === "address" && preview.algorithm_version === priorAddressAlgorithmId(routingPolicyFor(tripProvider(trip)), LEGACY_SCHEMA);
      if (preview.algorithm_version !== algorithm && !legacy) {
        throw new TerminalBusinessError(
          409,
          "ALGORITHM_CHANGED",
          "This preview was produced by a superseded algorithm; create a new preview.",
        );
      }
      // The preview must describe the current input version.
      if (commitVersionGuardEnabled && preview.base_version !== trip.version) {
        throw new TerminalBusinessError(
          409,
          "STALE_VERSION",
          "The trip changed since this preview; review a new preview.",
          { currentVersion: trip.version },
        );
      }

      // Re-validate the stored reviewed result against the CURRENT authoritative
      // roster/costs under the lock. Invalid stored JSON surfaces as an internal
      // error (no mutation), per C-14.
      const optimal = readPreviewResult(preview.optimal_result, isSharedPickupAlgorithm(preview.algorithm_version));
      const { input, address } = await readPlanInput(client, trip, preview, legacy);
      const exclusions = readPlanExclusions(preview.optimal_result);
      if (hasPlanExclusions(exclusions)) assertPlanExclusions(exclusions, input, optimal.assignments);
      if (address && "charges" in optimal) {
        const { stopOf } = groupSharedPickups(address.roster, input);
        const expected = priceSharedPickups(input, stopOf, optimal);
        if (!isDeepStrictEqual(expected.charges, optimal.charges)) {
          throw new Error("Stored pickup charges disagree with the frozen evidence.");
        }
      } else {
        assertFeasible(input, optimal);
      }

      // Copy the stored assignments atomically at version v+1.
      const committedVersion = trip.version + 1;
      await repo.commitPlan(client, {
        tripId,
        previewId: preview.id,
        algorithmVersion: preview.algorithm_version,
        committedVersion,
        assignments: optimal.assignments.map((a) => ({
          requestId: a.passengerId,
          driverId: a.driverId,
          pickupCost: a.cost,
        })),
      });

      return {
        httpStatus: 200,
        body: {
          previewId: preview.id,
          mutationVersion: committedVersion,
          matchedCount: optimal.matchedCount,
          totalCost: optimal.totalCost,
          ...(trip.location_mode === "address" ? { costUnit: "detour_seconds" } : {}),
          operation: { key, outcome: "applied" },
        },
      };
    },
    makeRequestId: requestId,
  });
}

async function lockTripOr404(client: Parameters<typeof repo.lockTrip>[0], tripId: string) {
  const trip = await repo.lockTrip(client, tripId);
  if (!trip) throw new TerminalBusinessError(404, "NOT_FOUND", "Trip not found.");
  return trip;
}
