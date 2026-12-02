// Address workflow through real PostgreSQL (L-02/L-03 backend): create → register
// → preview → commit → reload, with expected answers derived BY HAND from the
// catalog's directed seconds in data/fixture-places.json:
//
//   Delta->Alpha 403, Alpha->Hall 346, Delta->Hall 519       => 403+346-519 = 230 s
//   Delta->Bravo 239, Bravo->Hall 344                        => 239+344-519 =  64 s
//   Echo ->Alpha 240, Echo ->Bravo 474, Echo ->Hall 568      => 18 s and 250 s
//
// The matcher, projector and routing adapter are not used to derive them.

import { vi, afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Pool } from "pg";
import { createPool } from "../../src/db/pool.ts";
import { searchLocations } from "../../src/locations/selection-service.ts";
import { commitPreview } from "../../src/trips/commit.ts";
import { publishPlanEdit, publishPlanParticipantChange, publishSavedPlanPreview } from "../../src/trips/preview.ts";
import { __setFaultHook } from "../../src/trips/mutation.ts";
import { ownerPreview as publishPreview, ownerSnapshot as getTripSnapshot } from "./helpers/workspace.ts";
import { addRequest, editDriver } from "../../src/trips/service.ts";
import {
  APP,
  SETUP,
  createAddressTrip,
  key,
  registerDriver,
  registerPassenger,
  resetTestDatabase,
  useFixtureEnvironment,
  type FixtureEnv,
} from "./helpers/address.ts";

let env: FixtureEnv;
let pool: Pool;
let admin: Pool;

beforeEach(async () => {
  env = useFixtureEnvironment();
  vi.stubEnv("GROUPRIDE_TRAVEL_TIMES_MAX_AGE_DAYS", "0");
  await resetTestDatabase();
  pool = createPool(APP, 4);
  admin = createPool(SETUP, 1);
});
afterEach(async () => {
  await pool.end();
  await admin.end();
  env.dispose();
  vi.unstubAllEnvs();
});

const nameOf = (snapshot: NonNullable<Awaited<ReturnType<typeof getTripSnapshot>>>, id: string) =>
  [...snapshot.drivers, ...snapshot.requests].find((m) => m.id === id)?.name;

test("participant toggles rematch shared pickups offline and saved exclusions survive edits and reopening", async () => {
  const tripId = await createAddressTrip(pool);
  const dana = await registerDriver(pool, tripId, "Dana", "Driver Start Delta", 2);
  const eli = await registerDriver(pool, tripId, "Eli", "Driver Start Echo", 1);
  const riders = [];
  for (const name of ["Alex", "Casey", "Pat"]) riders.push(await registerPassenger(pool, tripId, name, "Pickup Alpha"));
  const [excludedId, ...includedIds] = riders.sort();
  const { version } = (await getTripSnapshot(pool, tripId))!;
  const staged = { baseVersion: version, exclusions: { driverIds: [dana], passengerIds: [excludedId] } };
  await expect(publishPlanParticipantChange(pool, tripId, { ...staged, baseVersion: version - 1 }))
    .rejects.toMatchObject({ code: "STALE_VERSION", currentVersion: version });
  await expect(publishPlanParticipantChange(pool, tripId, { ...staged, exclusions: { ...staged.exclusions, driverIds: [key()] } }))
    .rejects.toMatchObject({ httpStatus: 422, code: "INVALID_INPUT" });
  expect((await admin.query("SELECT 1 FROM match_previews WHERE trip_id = $1", [tripId])).rowCount).toBe(0);
  const { body: firstDraft } = await publishPlanParticipantChange(pool, tripId, staged);
  expect(firstDraft).toMatchObject({ exclusions: staged.exclusions, optimal: { matchedCount: 1, totalCost: 18 } });
  const { body: initial } = await publishPreview(pool, tripId);
  expect(initial.optimal).toMatchObject({ matchedCount: 3, totalCost: 248 });
  vi.stubEnv("GROUPRIDE_ADDRESS_PROVIDER", "off");
  const request = { baseVersion: initial.baseVersion, previewId: initial.previewId, role: "passenger", participantId: excludedId, excluded: true };
  const { body: two } = await publishPlanParticipantChange(pool, tripId, request);
  expect((await publishPlanParticipantChange(pool, tripId, request)).body).toEqual(two);
  expect(two).toMatchObject({ exclusions: { driverIds: [], passengerIds: [excludedId] }, optimal: {
    matchedCount: 2, totalCost: 230, unassignedPassengerIds: [excludedId],
    charges: [{ driverId: dana, stopId: excludedId, cost: 230, passengerIds: includedIds }],
  } });
  const driverChange = { baseVersion: two.baseVersion, previewId: two.previewId, role: "driver", participantId: dana, excluded: true };
  const { body: one } = await publishPlanParticipantChange(pool, tripId, driverChange);
  expect(one).toMatchObject({ exclusions: { driverIds: [dana], passengerIds: [excludedId] }, optimal: { matchedCount: 1, totalCost: 18 } });
  await expect(publishPlanEdit(pool, tripId, {
    baseVersion: one.baseVersion, previewId: one.previewId, passengerId: includedIds[0], driverId: dana,
  })).rejects.toMatchObject({ httpStatus: 422, message: /Include this participant/ });
  const { body: restored } = await publishPlanParticipantChange(pool, tripId, { ...driverChange, previewId: one.previewId, excluded: false });
  const { body: moved } = await publishPlanEdit(pool, tripId, {
    baseVersion: restored.baseVersion, previewId: restored.previewId, passengerId: includedIds[0], driverId: eli,
  });
  expect(moved).toMatchObject({ exclusions: two.exclusions, optimal: { matchedCount: 2, totalCost: 248 } });
  expect((await commitPreview(pool, tripId, key(), { previewId: moved.previewId })).httpStatus).toBe(200);
  const saved = (await getTripSnapshot(pool, tripId))!;
  expect(saved.planExclusions).toEqual(two.exclusions);
  expect(saved.requests.every(p => p.active)).toBe(true);
  await expect(publishPlanParticipantChange(pool, tripId, { ...request, previewId: moved.previewId }))
    .rejects.toMatchObject({ code: "STALE_VERSION", currentVersion: saved.version });
  const { body: reopened } = await publishSavedPlanPreview(pool, tripId, { baseVersion: saved.version });
  expect(reopened).toMatchObject({ exclusions: two.exclusions, optimal: moved.optimal });
  const { body: all } = await publishPlanParticipantChange(pool, tripId, {
    ...request, baseVersion: saved.version, previewId: reopened.previewId, excluded: false,
  });
  expect(all.exclusions).toBeUndefined();
  expect(all.optimal).toMatchObject({ matchedCount: 3, totalCost: 248 });
});

test("only a current address preview can be edited with the frozen quote and detour limits", async () => {
  const tripId = await createAddressTrip(pool);
  const dana = await registerDriver(pool, tripId, "Dana", "Driver Start Delta", 2);
  const strict = await registerDriver(pool, tripId, "Strict", "Driver Start Echo", 1, 0);
  const pat = await registerPassenger(pool, tripId, "Pat", "Pickup Alpha");
  const casey = await registerPassenger(pool, tripId, "Casey", "Pickup Alpha");
  const { body: initial } = await publishPreview(pool, tripId);
  expect(initial.optimal).toMatchObject({ matchedCount: 2, totalCost: 230 });
  expect((await commitPreview(pool, tripId, key(), { previewId: initial.previewId })).httpStatus).toBe(200);
  const version = initial.baseVersion + 1;
  const move = { baseVersion: version, previewId: initial.previewId, passengerId: pat, driverId: null };
  await expect(publishPlanEdit(pool, tripId, move))
    .rejects.toMatchObject({ httpStatus: 409, code: "STALE_VERSION", currentVersion: version });
  const { body: fresh } = await publishPreview(pool, tripId);
  const source = { baseVersion: version, previewId: fresh.previewId };

  await expect(publishPlanEdit(pool, tripId, { ...source, passengerId: pat, driverId: strict }))
    .rejects.toMatchObject({ httpStatus: 422, message: /detour limit/ });
  const { body: removed } = await publishPlanEdit(pool, tripId, { ...source, passengerId: pat, driverId: null });
  expect(removed.optimal).toMatchObject({ matchedCount: 1, totalCost: 230, unassignedPassengerIds: [pat],
    charges: [{ driverId: dana, passengerIds: [casey], cost: 230 }] });
  expect((await getTripSnapshot(pool, tripId))!.totals).toMatchObject({ matched: 2, totalCost: 230 });
  expect((await commitPreview(pool, tripId, key(), { previewId: removed.previewId })).httpStatus).toBe(200);
  const snapshot = (await getTripSnapshot(pool, tripId))!;
  expect(snapshot).toMatchObject({ version: version + 1, totals: { matched: 1, totalCost: 230 },
    assignments: [{ requestId: casey, driverId: dana }], stopCharges: [{ passengerIds: [casey], cost: 230 }] });
  expect(snapshot.requests.find(p => p.id === pat)?.active).toBe(true);

  await expect(publishPlanEdit(pool, tripId, {
    baseVersion: snapshot.version, previewId: removed.previewId, passengerId: pat, driverId: dana,
  })).rejects.toMatchObject({ httpStatus: 409, code: "STALE_VERSION", currentVersion: snapshot.version });
  const evidence = await admin.query("SELECT DISTINCT evidence FROM match_previews WHERE trip_id = $1 AND base_version = $2", [tripId, version]);
  expect(evidence.rowCount).toBe(1);
  vi.stubEnv("GROUPRIDE_ADDRESS_PROVIDER", "off");
  const { body: reopened } = await publishSavedPlanPreview(pool, tripId, { baseVersion: snapshot.version });
  expect(reopened).toMatchObject({ reopened: true, manual: true, optimal: removed.optimal });
  expect((await getTripSnapshot(pool, tripId))!.assignments).toEqual(snapshot.assignments);
});

test("a guest joining by invitation and a competing organizer commit serialize on the same trip row", async () => {
  const tripId = await createAddressTrip(pool);
  await registerDriver(pool, tripId, "Dana", "Driver Start Delta", 1);
  await registerPassenger(pool, tripId, "Pat", "Pickup Alpha");
  const first = await publishPreview(pool, tripId);
  expect((await commitPreview(pool, tripId, key(), { previewId: first.body.previewId })).httpStatus).toBe(200);
  const saved = (await getTripSnapshot(pool, tripId))!;
  expect(saved).toMatchObject({ status: "assigned", totals: { matched: 1, totalCost: 230 } });
  const reviewed = await publishPreview(pool, tripId);
  expect(reviewed.body.baseVersion).toBe(saved.version);

  const { body: suggestions } = await searchLocations(pool, { query: "pickup bravo", purpose: "pickup" }, undefined, undefined, saved.inviteId);
  const pickupSelectionToken = suggestions.suggestions.find(place => place.label === "GROUPRIDE FIXTURE — Pickup Bravo")?.token;
  expect(pickupSelectionToken).toBeTypeOf("string");
  const registrationBody = { name: "Brooke", pickupSelectionToken };
  const registrationKey = key();
  const commitKey = key();
  const organizer = createPool(APP, 1);
  let releaseGuest!: () => void;
  const guestCanCommit = new Promise<void>(resolve => { releaseGuest = resolve; });
  let guestPid: number | undefined;
  const clearHook = __setFaultHook(async (point, client) => {
    if (point !== "before-success-commit" || guestPid !== undefined) return;
    guestPid = (await client.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0].pid;
    await guestCanCommit;
  });
  const pending: Promise<unknown>[] = [];
  try {
    const organizerPid = (await organizer.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0].pid;
    const guest = addRequest(pool, saved.inviteId, registrationKey, registrationBody, true);
    pending.push(guest);
    await expect.poll(() => guestPid, { timeout: 3000 }).toBeTypeOf("number");

    const commit = commitPreview(organizer, tripId, commitKey, { previewId: reviewed.body.previewId });
    pending.push(commit);
    await expect.poll(async () => {
      const result = await admin.query<{ blockers: number[] }>("SELECT pg_blocking_pids($1) AS blockers", [organizerPid]);
      return result.rows[0].blockers;
    }, { interval: 10, timeout: 3000 }).toContain(guestPid);
    releaseGuest();

    const [joined, rejected] = await Promise.all([guest, commit]);
    expect(joined).toMatchObject({ httpStatus: 201, replayed: false, body: { mutationVersion: saved.version + 1 } });
    expect(rejected).toMatchObject({ httpStatus: 409, body: { error: { code: "STALE_VERSION" }, operation: { key: commitKey, outcome: "not_applied" } } });
    const replay = await addRequest(pool, saved.inviteId, registrationKey, registrationBody, true);
    expect(replay).toMatchObject({ httpStatus: 201, replayed: true, body: joined.body });
    const reloaded = (await getTripSnapshot(organizer, tripId))!;
    expect(reloaded).toMatchObject({ version: saved.version + 1, status: "needs_rematch", assignments: [] });
    expect(reloaded.requests.map(request => request.name).sort()).toEqual(["Brooke", "Pat"]);
    const { rows } = await admin.query("SELECT request_key, outcome, http_status FROM mutation_receipts WHERE request_key IN ($1, $2)", [registrationKey, commitKey]);
    expect(rows).toHaveLength(2);
    expect(rows).toEqual(expect.arrayContaining([
      { request_key: registrationKey, outcome: "applied", http_status: 201 },
      { request_key: commitKey, outcome: "not_applied", http_status: 409 },
    ]));
  } finally {
    releaseGuest();
    clearHook();
    await Promise.allSettled(pending);
    await organizer.end();
  }
});

describe("one driver, one passenger: 230 seconds", () => {
  test("preview, stored hit, commit and reload agree on 230 s with its meaning and provenance", async () => {
    const tripId = await createAddressTrip(pool);
    await registerDriver(pool, tripId, "Dana", "Driver Start Delta", 1);
    await registerPassenger(pool, tripId, "Pat", "Pickup Alpha");

    const preview = await publishPreview(pool, tripId);
    expect(preview.body.costUnit).toBe("detour_seconds");
    expect(preview.body.locationMode).toBe("address");
    expect(preview.body.optimal).toMatchObject({ matchedCount: 1, totalCost: 230 });
    expect(preview.body.optimal.assignments[0].cost).toBe(230);
    expect(preview.body.algorithmVersion).toBe("mincostflow-v1+address-evidence-4+fixture/drive/fixture-catalog-1/rounding-1+detour-rounding-2+shared-stop-1");
    expect(preview.body.estimate).toMatchObject({
      costUnit: "detour_seconds",
      provider: "fixture",
      routingPolicy: "fixture/drive/fixture-catalog-1/rounding-1",
      legs: { required: 3, fetched: 3, reused: 0, local: 0 },
    });
    expect(preview.body.estimate!.observedFrom).toBe(preview.body.estimate!.observedTo);

    // A repeated preview of the same version returns the SAME stored row, with its original observation time.
    const again = await publishPreview(pool, tripId);
    expect(again.body).toEqual(preview.body);
    expect((await admin.query("SELECT 1 FROM match_previews")).rowCount).toBe(1);

    const commit = await commitPreview(pool, tripId, key(), { previewId: preview.body.previewId });
    expect(commit.httpStatus).toBe(200);
    expect(commit.body).toMatchObject({ matchedCount: 1, totalCost: 230, costUnit: "detour_seconds" });

    // Reload from an independent connection.
    const reloadPool = createPool(APP, 1);
    const reloaded = (await getTripSnapshot(reloadPool, tripId).finally(() => reloadPool.end()))!;
    expect(reloaded).toMatchObject({ status: "assigned", locationMode: "address", costUnit: "detour_seconds", totals: { matched: 1, totalCost: 230 } });
    expect(reloaded.assignments).toEqual([
      expect.objectContaining({ pickupCost: 230 }),
    ]);
    expect(nameOf(reloaded, reloaded.assignments[0].requestId)).toBe("Pat");
    expect(nameOf(reloaded, reloaded.assignments[0].driverId)).toBe("Dana");
    expect(reloaded.estimate).toEqual(preview.body.estimate);
    expect(reloaded.venue?.label).toBe("GROUPRIDE FIXTURE — Event Hall");
    expect(reloaded.algorithmVersion).toBe(preview.body.algorithmVersion);
    // Display rows never carry coordinates or location IDs.
    expect(JSON.stringify(reloaded)).not.toMatch(/"lat"|"lon"|providerRef|fx-/);
    // The database holds the private evidence, with three directed legs.
    const evidence = (await admin.query<{ evidence: { legs: unknown[]; policy: string } }>("SELECT evidence FROM match_previews")).rows[0].evidence;
    expect(evidence.legs).toHaveLength(3);
    expect(evidence.policy).toBe("fixture/drive/fixture-catalog-1/rounding-1");
  });

  test("the detour limit is inclusive and per pair: 230 s needs a limit of at least 4 minutes", async () => {
    const tripId = await createAddressTrip(pool);
    const strict = await registerDriver(pool, tripId, "Strict", "Driver Start Delta", 1, 3); // 180 s < 230 s
    await registerPassenger(pool, tripId, "Pat", "Pickup Alpha");
    const excluded = await publishPreview(pool, tripId);
    expect(excluded.body.optimal).toMatchObject({ matchedCount: 0, totalCost: 0 });
    expect(excluded.body.optimal.unassignedPassengerIds).toHaveLength(1);

    const version = (await getTripSnapshot(pool, tripId))!.version;
    await editDriver(pool, tripId, strict, key(), { baseVersion: version, active: false });
    await registerDriver(pool, tripId, "Relaxed", "Driver Start Delta", 1, 4); // 240 s >= 230 s
    const included = await publishPreview(pool, tripId);
    expect(included.body.optimal).toMatchObject({ matchedCount: 1, totalCost: 230 });
  });
});

describe("two drivers, two passengers: coverage first, then 82 seconds", () => {
  test("the optimum pairs Delta->Bravo (64 s) with Echo->Alpha (18 s), not the 480 s alternative", async () => {
    const tripId = await createAddressTrip(pool);
    await registerDriver(pool, tripId, "Dana", "Driver Start Delta", 1);
    await registerDriver(pool, tripId, "Eli", "Driver Start Echo", 1);
    await registerPassenger(pool, tripId, "Pat", "Pickup Alpha");
    await registerPassenger(pool, tripId, "Ben", "Pickup Bravo");

    const preview = await publishPreview(pool, tripId);
    expect(preview.body.optimal.matchedCount).toBe(2);
    expect(preview.body.optimal.totalCost).toBe(82);
    expect(preview.body.estimate!.legs).toMatchObject({ required: 8, fetched: 8 });
    const snapshot = (await getTripSnapshot(pool, tripId))!;
    const pairs = preview.body.optimal.assignments.map((a) => [nameOf(snapshot, a.passengerId), nameOf(snapshot, a.driverId), a.cost]);
    expect(pairs.sort()).toEqual([["Ben", "Dana", 64], ["Pat", "Eli", 18]].sort());
    expect(preview.body.greedy.matchedCount).toBeLessThanOrEqual(2);

    // Save, then remove one offered seat: the whole plan clears and a rematch shows who needs a seat.
    const commit = await commitPreview(pool, tripId, key(), { previewId: preview.body.previewId });
    expect(commit.body).toMatchObject({ totalCost: 82 });
    const saved = (await getTripSnapshot(pool, tripId))!;
    const dana = saved.drivers.find((d) => d.name === "Dana")!;
    await editDriver(pool, tripId, dana.id, key(), { baseVersion: saved.version, seatCapacity: 0 });
    const cleared = (await getTripSnapshot(pool, tripId))!;
    expect(cleared).toMatchObject({ status: "needs_rematch", totals: { matched: 0 } });
    const rematch = await publishPreview(pool, tripId);
    expect(rematch.body.optimal.matchedCount).toBe(1);
    expect(rematch.body.optimal.unassignedPassengerIds).toHaveLength(1);
    expect(rematch.body.baseVersion).toBe(cleared.version);
  });
});

describe("identical coordinates resolve locally", () => {
  test("a pickup at the same coordinates as the driver's start costs 0 s with no provider observation for that leg", async () => {
    const tripId = await createAddressTrip(pool);
    await registerDriver(pool, tripId, "Dana", "Pickup Alpha", 1); // starts at Alpha
    await registerPassenger(pool, tripId, "Pat", "Pickup Alpha Annex"); // same coordinates as Alpha
    const preview = await publishPreview(pool, tripId);
    // D->P is local (0); P->V and D->V are both Alpha->Hall 346 s: extra = 0 + 346 - 346 = 0.
    expect(preview.body.optimal).toMatchObject({ matchedCount: 1, totalCost: 0 });
    expect(preview.body.estimate!.legs).toEqual({ required: 3, fetched: 2, reused: 0, local: 1 });
    const evidence = (await admin.query<{ evidence: { legs: Array<{ source: string; observedAt: string | null; seconds: number }> } }>("SELECT evidence FROM match_previews")).rows[0].evidence;
    const local = evidence.legs.filter((l) => l.source === "identical_endpoint");
    expect(local).toEqual([expect.objectContaining({ seconds: 0, observedAt: null })]);
    expect((await commitPreview(pool, tripId, key(), { previewId: preview.body.previewId })).httpStatus).toBe(200);
  });
});

describe("empty rosters make no provider request", () => {
  test("no passengers or no seats gives the ordinary empty plan, with zero required legs", async () => {
    const tripId = await createAddressTrip(pool);
    await registerDriver(pool, tripId, "Dana", "Driver Start Delta", 1);
    const preview = await publishPreview(pool, tripId);
    expect(preview.body.optimal).toEqual({ assignments: [], unassignedPassengerIds: [], matchedCount: 0, totalCost: 0,
      pricing: "shared-stop-v1", charges: [] });
    expect(preview.body.estimate).toMatchObject({ observedFrom: null, observedTo: null, legs: { required: 0, fetched: 0, reused: 0, local: 0 } });
  });
});

describe("commit trusts only evidence that matches the current roster", () => {
  async function previewed() {
    const tripId = await createAddressTrip(pool);
    await registerDriver(pool, tripId, "Dana", "Driver Start Delta", 1);
    await registerPassenger(pool, tripId, "Pat", "Pickup Alpha");
    return { tripId, preview: await publishPreview(pool, tripId) };
  }

  test("a stale preview is rejected after a roster change", async () => {
    const { tripId, preview } = await previewed();
    await registerPassenger(pool, tripId, "Late", "Pickup Bravo");
    const stale = await commitPreview(pool, tripId, key(), { previewId: preview.body.previewId });
    expect(stale.httpStatus).toBe(409);
    expect((stale.body as { error: { code: string } }).error.code).toBe("STALE_VERSION");
    expect((await getTripSnapshot(pool, tripId))!.status).toBe("open");
  });

  test.each([
    ["a changed duration", `UPDATE match_previews SET evidence = jsonb_set(evidence, '{legs,0,seconds}', '1')`],
    ["a dropped leg", `UPDATE match_previews SET evidence = jsonb_set(evidence, '{legs}', (evidence->'legs') - 0)`],
    ["another policy", `UPDATE match_previews SET evidence = jsonb_set(evidence, '{policy}', '"other"')`],
    ["a changed threshold", `UPDATE match_previews SET evidence = jsonb_set(evidence, '{drivers,0,maxDetourMinutes}', '1')`],
    ["wiped evidence", `UPDATE match_previews SET evidence = '{}'::jsonb`],
  ])("corrupt evidence (%s) fails commit safely and leaves the prior plan intact", async (_name, sql) => {
    const { tripId, preview } = await previewed();
    await admin.query(sql);
    const k = key();
    const failed = await commitPreview(pool, tripId, k, { previewId: preview.body.previewId });
    expect(failed.httpStatus).toBe(500);
    expect((failed.body as { error: { code: string } }).error.code).toBe("INTERNAL_ERROR");
    const snapshot = (await getTripSnapshot(pool, tripId))!;
    expect(snapshot).toMatchObject({ status: "open", totals: { matched: 0 } });
    expect((await admin.query("SELECT 1 FROM assignments")).rowCount).toBe(0);
    // The failure is a durable receipt; a retry replays it rather than applying later.
    expect((await commitPreview(pool, tripId, k, { previewId: preview.body.previewId })).replayed).toBe(true);
  });

  test("a stored hit and a commit of a current preview need no provider; a cold preview does", async () => {
    const { tripId, preview } = await previewed();
    process.env.GROUPRIDE_ADDRESS_PROVIDER = "off";
    const hit = await publishPreview(pool, tripId);
    expect(hit.body).toEqual(preview.body); // a stored hit is local
    const commit = await commitPreview(pool, tripId, key(), { previewId: preview.body.previewId });
    expect(commit.httpStatus).toBe(200); // commit needs no provider call and no second solve
    const saved = (await getTripSnapshot(pool, tripId))!;
    expect(saved.status).toBe("assigned"); // a saved plan stays readable with the provider disabled
    expect(saved.estimate?.provider).toBe("fixture");
    // A roster change needs a NEW estimate, which needs the provider.
    process.env.GROUPRIDE_ADDRESS_PROVIDER = "fixture";
    await registerPassenger(pool, tripId, "Late", "Pickup Bravo");
    process.env.GROUPRIDE_ADDRESS_PROVIDER = "off";
    await expect(publishPreview(pool, tripId)).rejects.toMatchObject({ code: "ROUTING_UNAVAILABLE" });
    expect((await admin.query("SELECT 1 FROM match_previews")).rowCount).toBe(1); // nothing partial published
  });
});
