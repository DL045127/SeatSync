import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Pool } from "pg";
import { runPreview } from "../../src/app/api/http.ts";
import { PreviewDeadline } from "../../src/db/deadline.ts";
import { createPool } from "../../src/db/pool.ts";
import * as matching from "../../src/matching/index.ts";
import { SharedPickupRunner } from "../../src/matching/shared-pickup/runner.ts";
import type { SharedPickupResult } from "../../src/matching/types.ts";
import { commitPreview } from "../../src/trips/commit.ts";
import { publishPreview as publishWithDeadline } from "../../src/trips/preview.ts";
import { editDriver, withdrawRequest } from "../../src/trips/service.ts";
import {
  APP, SETUP, addSyntheticDriver, addSyntheticPassenger, createSyntheticTrip, installRouting,
  key, resetTestDatabase, spots, useFixtureEnvironment, type FixtureEnv, type RoutingDouble,
} from "./helpers/address.ts";
import { ownerPreview as publishPreview, ownerSecret, ownerSnapshot as getTripSnapshot } from "./helpers/workspace.ts";

let env: FixtureEnv;
let pool: Pool;
let admin: Pool;
let routing: RoutingDouble | undefined;

beforeEach(async () => {
  env = useFixtureEnvironment();
  vi.stubEnv("GROUPRIDE_TRAVEL_TIMES_MAX_AGE_DAYS", "0");
  await resetTestDatabase();
  pool = createPool(APP, 4);
  admin = createPool(SETUP, 1);
});

afterEach(async () => {
  routing?.restore();
  routing = undefined;
  vi.restoreAllMocks();
  await pool.end();
  await admin.end();
  env.dispose();
  vi.unstubAllEnvs();
});

async function trip(seats: number, otherSeats = 1, sharedCost = 240, sharedPickup = true) {
  const [venue, startA, startB, pickup, distinctPickup] = spots("shared-charge", 5);
  routing = installRouting((from, to) => {
    if (to.lon === venue.lon) return from.lon === startA.lon || from.lon === startB.lon ? 1200 : 600;
    return 600 + (from.lon === startA.lon ? sharedCost : 180);
  });
  const tripId = await createSyntheticTrip(pool, venue);
  const first = await addSyntheticDriver(pool, tripId, "Dana", startA, seats, 4);
  const second = await addSyntheticDriver(pool, tripId, "Lee", startB, otherSeats, 4);
  const riders = [
    await addSyntheticPassenger(pool, tripId, "Alex", pickup),
    await addSyntheticPassenger(pool, tripId, "Casey", sharedPickup ? { ...pickup, ref: "shared-charge-other-label" } : distinctPickup),
  ].sort();
  return { tripId, first, second, riders, stopId: riders[0] };
}

test("exact Preview charges a shared car once, Save and replay keep the total, and a forced split charges both cars", async () => {
  const { tripId, first, second, riders, stopId } = await trip(2);
  const preview = (await publishPreview(pool, tripId)).body;
  const shared = { driverId: first, stopId, cost: 240, passengerIds: riders };
  expect(preview.optimal).toMatchObject({ pricing: "shared-stop-v1", matchedCount: 2, totalCost: 240,
    charges: [shared], assignments: riders.map(passengerId => ({ passengerId, driverId: first, cost: 240 })) });
  expect(preview.greedy).toMatchObject({ pricing: "shared-stop-v1", matchedCount: 2, totalCost: 420 });
  const commitKey = key();
  const save = () => commitPreview(pool, tripId, commitKey, { previewId: preview.previewId });
  const saved = await save();
  expect(saved).toMatchObject({ httpStatus: 200, body: { matchedCount: 2, totalCost: 240 } });
  expect(await save()).toMatchObject({ replayed: true, body: saved.body });
  const dashboard = (await getTripSnapshot(pool, tripId))!;
  expect(dashboard).toMatchObject({ totals: { matched: 2, totalCost: 240 }, stopCharges: [shared] });
  expect(dashboard.assignments).toHaveLength(2);

  expect((await editDriver(pool, tripId, first, key(), { baseVersion: dashboard.version, seatCapacity: 1 })).httpStatus).toBe(200);
  expect(await getTripSnapshot(pool, tripId)).toMatchObject({ status: "needs_rematch", assignments: [], totals: { totalCost: 0 } });
  routing!.reset();
  routing!.setOutage(true);
  const split = (await publishPreview(pool, tripId)).body;
  expect(split.optimal).toMatchObject({ matchedCount: 2, totalCost: 420, charges: expect.arrayContaining([
    { driverId: first, stopId, cost: 240, passengerIds: [expect.any(String)] },
    { driverId: second, stopId, cost: 180, passengerIds: [expect.any(String)] },
  ]) });
  expect((await commitPreview(pool, tripId, key(), { previewId: split.previewId })).httpStatus).toBe(200);
  expect(await getTripSnapshot(pool, tripId)).toMatchObject({ totals: { matched: 2, totalCost: 420 },
    stopCharges: (split.optimal as SharedPickupResult).charges });
  const version = (await getTripSnapshot(pool, tripId))!.version;
  expect((await withdrawRequest(pool, tripId, riders[0], key(), { baseVersion: version, active: false })).httpStatus).toBe(200);
  const rematch = (await publishPreview(pool, tripId)).body;
  expect(rematch.optimal).toMatchObject({ matchedCount: 1, totalCost: 180,
    charges: [{ driverId: second, stopId: riders[1], cost: 180, passengerIds: [riders[1]] }] });
  expect(routing!.stats.attempts).toBe(0);
});

test("Save rejects missing, duplicate, extra and wrong stop charges, including a balanced swap between cars", async () => {
  const { tripId, first, riders } = await trip(1);
  const { previewId, optimal } = (await publishPreview(pool, tripId)).body;
  const correct = optimal as SharedPickupResult;
  expect(correct.charges).toHaveLength(2);
  const mutations: Array<[string, (plan: SharedPickupResult) => void]> = [
    ["missing", plan => { plan.charges.pop(); }],
    ["duplicate", plan => { plan.charges.push({ ...plan.charges[0] }); }],
    ["extra", plan => { plan.charges.push({ ...plan.charges[0], stopId: riders[1] }); }],
    ["wrong stop ID with correct membership and total", plan => {
      plan.charges.find(charge => charge.driverId === first)!.stopId = riders[1];
    }],
    ["costs swapped while the total and charge-to-assignment agreement stay valid", plan => {
      const [a, b] = plan.charges;
      [a.cost, b.cost] = [b.cost, a.cost];
      for (const assignment of plan.assignments) assignment.cost = assignment.driverId === a.driverId ? a.cost : b.cost;
      expect(plan.charges.reduce((sum, charge) => sum + charge.cost, 0)).toBe(correct.totalCost);
    }],
  ];
  for (const [name, mutate] of mutations) {
    const plan = structuredClone(correct);
    mutate(plan);
    await admin.query("UPDATE match_previews SET optimal_result=$2 WHERE id=$1", [previewId, plan]);
    const failed = await commitPreview(pool, tripId, key(), { previewId });
    expect(failed.httpStatus, name).toBe(500);
    expect(await getTripSnapshot(pool, tripId)).toMatchObject({ committedPreviewId: null, assignments: [] });
  }
  await admin.query("UPDATE match_previews SET optimal_result=$2 WHERE id=$1", [previewId, correct]);
  expect((await commitPreview(pool, tripId, key(), { previewId })).httpStatus).toBe(200);
});

test("a served stop with a zero detour still requires an explicit charge", async () => {
  const { tripId, first, stopId, riders } = await trip(2, 0, 0);
  const { optimal, previewId } = (await publishPreview(pool, tripId)).body;
  expect(optimal).toMatchObject({ totalCost: 0, matchedCount: 2,
    charges: [{ driverId: first, stopId, cost: 0, passengerIds: riders }] });
  await admin.query("UPDATE match_previews SET optimal_result=jsonb_set(optimal_result, '{charges}', '[]') WHERE id=$1", [previewId]);
  expect((await commitPreview(pool, tripId, key(), { previewId })).httpStatus).toBe(500);
});

test("an unproved worker result publishes no preview and an ordinary retry can succeed", async () => {
  const { tripId } = await trip(2);
  vi.spyOn(SharedPickupRunner.prototype, "submit").mockResolvedValueOnce({
    admitted: true, worker: "warm", ms: 3000, cancelled: false,
    reply: { result: { kind: "timeout" } },
  });
  const failed = await runPreview(() => publishPreview(pool, tripId));
  expect(failed.status).toBe(503);
  expect(await failed.json()).toMatchObject({ error: { code: "MATCHING_UNAVAILABLE" } });
  expect((await pool.query("SELECT 1 FROM match_previews WHERE trip_id=$1", [tripId])).rowCount).toBe(0);
  expect((await publishPreview(pool, tripId)).body.optimal).toMatchObject({ matchedCount: 2, totalCost: 240 });
});

test("a coordinate-only preview becomes stale for Save but a previously saved two-rider total remains readable", async () => {
  const { tripId } = await trip(2, 0);
  const first = (await publishPreview(pool, tripId)).body;
  const priorAlgorithm = first.algorithmVersion.replace(/\+shared-stop-1$/, "");
  const downgrade = (previewId: string) => admin.query(
    `UPDATE match_previews SET algorithm_version=$2,
      optimal_result=jsonb_set(optimal_result - 'pricing' - 'charges', '{totalCost}', '480'),
      greedy_result=jsonb_set(greedy_result - 'pricing' - 'charges', '{totalCost}', '480') WHERE id=$1`,
    [previewId, priorAlgorithm],
  );
  await downgrade(first.previewId);
  expect(await commitPreview(pool, tripId, key(), { previewId: first.previewId })).toMatchObject({
    httpStatus: 409, body: { error: { code: "ALGORITHM_CHANGED" } },
  });
  routing!.reset();
  routing!.setOutage(true);
  const fresh = (await publishPreview(pool, tripId)).body;
  expect(fresh.optimal.totalCost).toBe(240);
  expect(fresh.baseVersion).toBe(first.baseVersion);
  expect(fresh.previewId).not.toBe(first.previewId);
  expect(routing!.stats.attempts).toBe(0);
  expect((await commitPreview(pool, tripId, key(), { previewId: fresh.previewId })).httpStatus).toBe(200);
  // Attach the saved assignments to the same-version historical preview.
  await admin.query("UPDATE trips SET algorithm_version=$2, committed_preview_id=$3 WHERE id=$1",
    [tripId, priorAlgorithm, first.previewId]);
  const old = (await getTripSnapshot(pool, tripId))!;
  expect(old.totals).toMatchObject({ matched: 2, totalCost: 480 });
  expect(old.stopCharges).toBeUndefined();
});

test.each(["optimal", "greedy"] as const)("ISSUE-158: cached %s cannot combine distinct equal-cost pickups", async planName => {
  const { tripId, first, riders } = await trip(2, 0, 240, false);
  const correct = (await publishPreview(pool, tripId)).body;
  expect(correct[planName]).toMatchObject({ totalCost: 480, charges: riders.map(stopId => ({
    driverId: first, stopId, cost: 240, passengerIds: [stopId],
  })) });
  const corrupted = { ...correct[planName], totalCost: 240,
    charges: [{ driverId: first, stopId: riders[0], cost: 240, passengerIds: riders }] };
  await admin.query(`UPDATE match_previews
    SET optimal_result = CASE WHEN $3 THEN $2 ELSE optimal_result END,
        greedy_result = CASE WHEN $3 THEN greedy_result ELSE $2 END WHERE id=$1`,
    [correct.previewId, corrupted, planName === "optimal"]);
  routing!.reset();
  const failed = await runPreview(() => publishPreview(pool, tripId));
  expect(failed.status).toBe(500);
  expect(await failed.json()).toMatchObject({ error: { code: "INTERNAL_ERROR" } });
  expect(routing!.stats.attempts).toBe(0);
});

test.each([false, true])("ISSUE-159: matching reserves the last second before dispatch (shared pickup: %s)", async sharedPickup => {
  const { tripId } = await trip(2, 0, 240, sharedPickup);
  vi.spyOn(performance, "now").mockReturnValue(1000);
  const flow = vi.spyOn(matching, "computeMatch");
  const worker = vi.spyOn(SharedPickupRunner.prototype, "submit");
  await expectMatchingExpiry(tripId, 700);
  expect(flow).not.toHaveBeenCalled();
  expect(worker).not.toHaveBeenCalled();
});

async function expectMatchingExpiry(tripId: string, budget: number) {
  const failed = await runPreview(() => publishWithDeadline(pool, tripId, new PreviewDeadline(budget), ownerSecret(tripId)));
  expect(failed.status).toBe(503);
  expect(await failed.json()).toMatchObject({ error: { code: "MATCHING_UNAVAILABLE" } });
  expect((await pool.query("SELECT 1 FROM match_previews WHERE trip_id=$1", [tripId])).rowCount).toBe(0);
}

test.each([
  { budget: 1800, finish: 1900 },
  { budget: 10000, finish: 4001 },
])("ISSUE-159: a flow result after the matching cutoff is discarded ($budget ms request)", async ({ budget, finish }) => {
  const { tripId } = await trip(2, 0, 240, false);
  const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
  const computeMatch = matching.computeMatch;
  const flow = vi.spyOn(matching, "computeMatch").mockImplementationOnce(input => {
    const result = computeMatch(input);
    clock.mockReturnValue(finish);
    return result;
  });
  await expectMatchingExpiry(tripId, budget);
  expect(flow).toHaveBeenCalledTimes(1);
});

test("ISSUE-159: a proved worker result received after the matching cutoff is discarded", async () => {
  const { tripId, first, riders, stopId } = await trip(2, 0);
  const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
  const worker = vi.spyOn(SharedPickupRunner.prototype, "submit").mockImplementationOnce(async () => {
    clock.mockReturnValue(1900);
    return { admitted: true, worker: "warm", ms: 900, cancelled: false, reply: {
      version: { major: 1, minor: 16, patch: 0, string: "1.16.0", gitHash: "f3f113d" },
      result: { kind: "optimal", method: "highs", modelStatus: 7, lowerBound: 240, plan: {
        matchedCount: 2, totalCost: 240, unassignedPassengerIds: [],
        assignments: riders.map(passengerId => ({ passengerId, driverId: first })),
        charges: [{ driverId: first, stopId, cost: 240 }],
      } },
    } };
  });
  await expectMatchingExpiry(tripId, 1800);
  expect(worker).toHaveBeenCalledTimes(1);
});
