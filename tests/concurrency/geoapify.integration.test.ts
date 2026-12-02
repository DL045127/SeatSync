import { startMatrixStub, type MatrixRequest as RequestBody } from "./helpers/matrix-loopback.ts";
import type { Pool } from "pg";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { PreviewDeadline } from "../../src/db/deadline.ts";
import { __setTransactionCommitFaultHook } from "../../src/db/transaction.ts";
import * as permits from "../../src/trips/routing-permit.ts";
import * as travelTimes from "../../src/trips/travel-times.ts";
import * as telemetry from "../../src/trips/preview-telemetry.ts";
import { legKey, requiredPairs, type AddressPoint, type AddressRoster, type Leg } from "../../src/matching/address.ts";
import { coordinateKey, planMatrix } from "../../src/routing/matrix.ts";
import { computeAddressPreview } from "../../src/trips/address-preview.ts";
import { editDriver, editRequest, getTripSnapshot } from "../../src/trips/service.ts";
import { commitPreview } from "../../src/trips/commit.ts";
import { runPreview } from "../../src/app/api/http.ts";
import { createPool } from "../../src/db/pool.ts";
import { geoapifyRoutingAdapter, GeoapifyRateLimit } from "../../src/routing/geoapify.ts";
import { __setRoutingAdapterForTests, routingPolicyFor } from "../../src/routing/index.ts";
import { __setPublishBarrier, publishPreview } from "../../src/trips/preview.ts";
import {
  APP, SETUP, addSyntheticDriver, addSyntheticPassenger, createSyntheticTrip,
  mint, resetTestDatabase, spots, useFixtureEnvironment, type FixtureEnv,
} from "./helpers/address.ts";

const [venue, driver, pickup] = spots("matrix", 3);
const waypoint = ({ lon, lat }: typeof venue) => ({ location: [lon, lat] });
const profile = { mode: "drive", traffic: "free_flow", type: "balanced", units: "metric", max_speed: 140 };
const times = new Map([
  [JSON.stringify([waypoint(driver), waypoint(pickup)]), 403.25],
  [JSON.stringify([waypoint(driver), waypoint(venue)]), 519.5],
  [JSON.stringify([waypoint(pickup), waypoint(venue)]), 346.75],
]);

test.each([
  { name: "scattered workspace hits", credits: [400, 500, 500], chosen: "P0", requests: [[16, 20], [4, 50]] },
  { name: "coordinate reuse with empty store", credits: [424, 500, 520], chosen: "P0", requests: [[14, 26], [6, 24], [20, 1]] },
  { name: "aligned workspace hits", credits: [500, 480, 480], chosen: "P1", requests: [[20, 48]] },
  { name: "fragmented workspace hits", credits: [500, 546, 400], chosen: "P2", requests: [[14, 40]] },
] as const)("SC-04: dispatches the lowest-credit rectangles for $name", async ({ name, credits, chosen, requests }) => {
  const asPoint = (spot: typeof venue): AddressPoint => ({ ...spot, id: randomUUID(), providerRef: spot.ref });
  const starts = spots("pricing-driver", 20, 200).map(asPoint);
  const pickups = spots("pricing-pickup", 50, 250).map(asPoint);
  const roster: AddressRoster = {
    venue: asPoint(venue),
    drivers: starts.map(location => ({ id: randomUUID(), active: true, seatCapacity: 2, maxDetourMinutes: 15, location })),
    passengers: pickups.map(location => ({ id: randomUUID(), active: true, location })),
  };
  const required = requiredPairs(roster);
  const baselineKnown = new Set<string>();
  const trip = new Map<string, Leg>();
  const history: AddressPoint[] = [];
  const workspace = new Map<string, Leg>();
  const observedAt = "2026-11-24T00:00:00.000Z";
  for (const { from, to } of required) {
    const i = starts.indexOf(from);
    const j = pickups.indexOf(to);
    const key = legKey(from.id, to.id);
    const observation: Leg = { from: from.id, to: to.id, seconds: 60, source: "provider", observedAt };
    const knownById = j < 0
      ? name !== "coordinate reuse with empty store" || i < 0
      : (name === "scattered workspace hits" && i < 16 && j >= 20)
        || (name === "coordinate reuse with empty store" && (i < 14 ? j >= 26 : j < 26));
    if (knownById) {
      baselineKnown.add(key);
      trip.set(key, observation);
    } else if (name === "coordinate reuse with empty store" && j >= 0) {
      const localColumn = i < 14 ? j : j - 26;
      if (localColumn === i || (i < 8 && localColumn === i + 14)) {
        const old = { ...to, id: randomUUID() };
        history.push(old);
        trip.set(legKey(from.id, old.id), { ...observation, to: old.id, seconds: null });
      }
    } else if (j >= 0 && (
      (name === "scattered workspace hits" && j === i)
      || (name === "aligned workspace hits" && j >= 48)
      || (name === "fragmented workspace hits" && (i >= 14 || j >= 40 || j === i))
    )) {
      workspace.set(key, observation);
    }
  }
  const baseline = travelTimes.missingTravelPairs(required, new Map([...trip].filter(([key]) => baselineKnown.has(key))));
  const observations = travelTimes.settledCoordinateObservations(roster, trip, history, new Map());
  const candidate = new Map([...workspace, ...travelTimes.expandTripObservations(required, observations, trip)]);
  const misses = travelTimes.missingTravelPairs(required, candidate);
  const selection = planMatrix(required, baseline, misses, roster.venue);
  expect(["P0", "P1", "P2"].map(id => selection.alternatives.find(p => p.plan === id)?.predictedBaseCredits))
    .toEqual(credits);

  stub.respondWith((res, body) => {
    const response = matrix(body);
    for (const row of response.sources_to_targets) for (const cell of row) cell.time = 120;
    res.end(JSON.stringify(response));
  });
  const adapter = geoapifyRoutingAdapter({ endpoint: stub.endpoint, apiKey: "stub-key", limit: new GeoapifyRateLimit() });
  const refreshed = new Map<string, Leg>();
  const settled = new Map<string, Leg>();
  const result = await computeAddressPreview(roster, {
    provider: "geoapify", policyId: adapter.policyId, adapter: () => adapter, baselineKnown, settled,
    recordBatch: batch => {
      for (const { leg } of batch) refreshed.set(legKey(leg.from, leg.to), leg);
    },
  }, candidate);
  const actualShapes = stub.calls.map(({ body }) => [body.sources.length, body.targets.length]);
  expect(actualShapes).toEqual(requests);
  const dispatched = new Set(stub.calls.flatMap(({ body }) => body.sources
    .flatMap(from => body.targets.map(to => JSON.stringify([from.location, to.location])))));
  for (const { from, to } of misses) {
    expect(dispatched.has(JSON.stringify([[from.lon, from.lat], [to.lon, to.lat]]))).toBe(true);
  }
  for (const [sources, targets] of actualShapes) expect(sources * targets).toBeLessThanOrEqual(1000);
  const baseCredits = actualShapes.reduce((sum, [sources, targets]) =>
    sum + (sources > targets ? sources * Math.min(targets, 10) : targets * Math.min(sources, 10)), 0);
  expect(result.matrix).toEqual({
    plan: chosen, requests: actualShapes, predictedBaseCredits: baseCredits,
    cells: actualShapes.reduce((sum, [sources, targets]) => sum + sources * targets, 0),
  });
  expect(baseCredits).toBeLessThanOrEqual(credits[0]);
  const coordinateLegs = new Map(result.evidence.legs.map(leg => [legKey(leg.from, leg.to), leg]));
  const stored = new Map(required.flatMap(({ from, to }) => {
    const leg = coordinateLegs.get(legKey(coordinateKey(from), coordinateKey(to)));
    return leg ? [[legKey(from.id, to.id), { ...leg, from: from.id, to: to.id }] as const] : [];
  }));
  for (const { from, to } of misses) expect(stored.get(legKey(from.id, to.id))?.seconds).toBe(120);
  let refetched = 0;
  for (const [key, leg] of candidate) {
    if (!stored.has(key)) continue;
    expect(stored.get(key)).toMatchObject(leg);
    expect(settled.has(key)).toBe(false);
    if (refreshed.has(key)) {
      refetched++;
      expect(refreshed.get(key)?.seconds).toBe(120);
    }
  }
  expect(refetched).toBe(name === "aligned workspace hits" ? 0
    : name === "scattered workspace hits" ? 20 : name === "fragmented workspace hits" ? 14 : 28);
});

function matrix(body: RequestBody) {
  return {
    // Deliberately different from the submitted locations.
    sources: body.sources.map(() => ({ location: [0, 0] })),
    targets: body.targets.map(() => ({ location: [0, 0] })),
    sources_to_targets: body.sources.map((source, i) => body.targets.map((target, j) => ({
      source_index: i, target_index: j, time: times.get(JSON.stringify([source, target])) ?? null,
    }))),
  };
}

let env: FixtureEnv;
let pool: Pool;
let stub: Awaited<ReturnType<typeof startMatrixStub>>;
let tripId: string;
let firstDriver: string;
function install(apiKey = "stub-key", timeoutMs = 5_000) {
  __setRoutingAdapterForTests(geoapifyRoutingAdapter({
    apiKey, timeoutMs, endpoint: stub.endpoint, limit: new GeoapifyRateLimit(),
  }));
}
const preview = () => runPreview(() => publishPreview(pool, tripId));
beforeEach(async () => {
  env = useFixtureEnvironment();
  await resetTestDatabase();
  pool = createPool(APP, 3);
  tripId = await createSyntheticTrip(pool, venue);
  firstDriver = await addSyntheticDriver(pool, tripId, "D", driver, 1);
  await addSyntheticPassenger(pool, tripId, "P", pickup);
  // D's live search is outside this checkpoint. Seed the provider namespace on
  // the three fictional, already-confirmed snapshots before the first preview.
  await pool.query("UPDATE trips SET venue_location = venue_location || $2::jsonb WHERE id = $1", [tripId, { provider: "geoapify" }]);
  await pool.query("UPDATE drivers SET location = location || $2::jsonb WHERE trip_id = $1", [tripId, { provider: "geoapify" }]);
  await pool.query("UPDATE ride_requests SET location = location || $2::jsonb WHERE trip_id = $1", [tripId, { provider: "geoapify" }]);
  process.env.GROUPRIDE_ADDRESS_PROVIDER = "geoapify";
  stub = await startMatrixStub((res, body) => res.end(JSON.stringify(matrix(body))));
  install();
});
afterEach(async () => {
  __setRoutingAdapterForTests(undefined);
  await stub?.close();
  await pool?.end();
  env.dispose();
});

test("L-13: two directed rectangles, pinned profile, fractions and immutable endpoints", async () => {
  const res = await preview();
  expect(res.status).toBe(200);
  const result = await res.json();
  // 403.25 + 346.75 - 519.50 = 230.50, rounded once.
  expect(result.optimal).toMatchObject({ matchedCount: 1, totalCost: 231 });
  expect(stub.calls.map((call) => call.body)).toEqual([
    { ...profile, sources: [waypoint(driver)], targets: [waypoint(pickup)] },
    { ...profile, sources: [waypoint(driver), waypoint(pickup)], targets: [waypoint(venue)] },
  ]);
  for (const call of stub.calls) {
    expect(call).toMatchObject({ method: "POST", url: "/v1/routematrix?apiKey=stub-key", type: "application/json" });
  }
  const { evidence } = (await pool.query("SELECT evidence FROM match_previews WHERE trip_id=$1", [tripId])).rows[0];
  expect(evidence.venue).toMatchObject({ lon: venue.lon, lat: venue.lat });
  expect(evidence.drivers[0].location).toMatchObject({ lon: driver.lon, lat: driver.lat });
  expect(evidence.passengers[0].location).toMatchObject({ lon: pickup.lon, lat: pickup.lat });
  expect(evidence.legs.map((leg: { seconds: number }) => leg.seconds).sort()).toEqual([346.75, 403.25, 519.5]);
  __setRoutingAdapterForTests(undefined);
  process.env.GROUPRIDE_ADDRESS_PROVIDER = "off";
  expect(result.estimate.routingPolicy).toBe(routingPolicyFor("geoapify"));
  expect(await (await preview()).json()).toEqual(result);
});

test("L-13: explicit null excludes an edge", async () => {
  stub.respondWith((res, body) => {
    const response = matrix(body);
    if (stub.calls.length === 1) response.sources_to_targets[0][0].time = null;
    res.end(JSON.stringify(response));
  });
  expect(await (await preview()).json()).toMatchObject({ optimal: { matchedCount: 0 } });
});

test.each(["401", "403", "429", "invalid JSON", "wrong index", "missing row", "string time",
  "missing time", "negative time", "duplicate row", "socket lost", "stalled body", "missing key"])(
  "L-13: %s leaves no published row or receipt and a retry recovers", async (failure) => {
    const receipts = async () => (await pool.query("SELECT count(*) FROM mutation_receipts")).rows[0].count;
    const before = await receipts();
    if (failure === "missing key") install("");
    if (failure === "stalled body") install("stub-key", 350);
    stub.respondWith((res, body) => {
      const good = matrix(body);
      if (stub.calls.length !== 2) { res.end(JSON.stringify(good)); return; }
      const cells = good.sources_to_targets;
      switch (failure) {
        case "401": case "403": case "429":
          res.writeHead(Number(failure), { "retry-after": "7" }).end("upstream detail"); return;
        case "invalid JSON": res.end("{"); return;
        case "socket lost": res.destroy(); return;
        case "stalled body": res.writeHead(200).write("{"); return;
        case "wrong index": cells[0][0].target_index = 1; break;
        case "missing row": cells.pop(); break;
        case "duplicate row": cells[1] = cells[0]; break;
        case "string time": Object.assign(cells[0][0], { time: "90" }); break;
        case "missing time": Reflect.deleteProperty(cells[0][0], "time"); break;
        case "negative time": cells[0][0].time = -1; break;
      }
      res.end(JSON.stringify(good));
    });
    const response = await preview();
    expect(response.status).toBe(503);
    const payload = await response.json();
    expect(payload).toEqual({ error: {
      code: failure === "429" ? "ROUTING_QUOTA" : "ROUTING_UNAVAILABLE",
      message: expect.any(String), requestId: expect.any(String),
    } });
    expect(JSON.stringify(payload)).not.toMatch(/stub-key|upstream detail/);
    expect(stub.calls).toHaveLength(failure === "missing key" ? 0 : 2);
    if (failure === "429") {
      expect(response.headers.get("retry-after")).toBe("7");
      expect((await preview()).status).toBe(503);
      expect(stub.calls).toHaveLength(2);
    }
    expect((await pool.query("SELECT id FROM match_previews WHERE trip_id=$1", [tripId])).rowCount).toBe(0);
    expect(await receipts()).toBe(before);
    install();
    stub.respondWith((res, body) => { res.end(JSON.stringify(matrix(body))); });
    expect((await preview()).status).toBe(200);
    expect((await pool.query("SELECT id FROM match_previews WHERE trip_id=$1", [tripId])).rowCount).toBe(1);
  },
);

function barrier() {
  let open!: () => void;
  const reached = new Promise<void>((resolve) => { open = resolve; });
  return { reached, open };
}

test("ISSUE-076: three queued versions publish one winner with no repeated provider cells", async () => {
  const { version } = (await pool.query("SELECT version FROM trips WHERE id=$1", [tripId])).rows[0];
  const computed = barrier();
  const release = barrier();
  const middleQueued = barrier();
  const lastQueued = barrier();
  const restorePublish = __setPublishBarrier(async () => {
    computed.open(); // both rectangles have been decoded before the first publisher gets here
    await release.reached;
  });
  const acquire = permits.acquireRouting;
  const admission = vi.spyOn(permits, "acquireRouting").mockImplementation((...args) => {
    const waiting = acquire(...args);
    // The original holder is gated, so neither newer acquire can return a permit yet.
    if (args[1] === version + 1) middleQueued.open();
    if (args[1] === version + 2) lastQueued.open();
    return waiting;
  });
  const requests = [preview()];
  try {
    await computed.reached;
    const changeSeats = (baseVersion: number, seatCapacity: number) =>
      editDriver(pool, tripId, firstDriver, randomUUID(), { baseVersion, seatCapacity });
    expect((await changeSeats(version, 2)).httpStatus).toBe(200);
    requests.push(preview());
    await middleQueued.reached;
    expect((await changeSeats(version + 1, 3)).httpStatus).toBe(200);
    requests.push(preview());
    await lastQueued.reached;
    release.open();

    const [old, middle, latest] = await Promise.all(requests);
    expect([old.status, middle.status, latest.status]).toEqual([409, 409, 200]);
    for (const res of [old, middle]) {
      expect(await res.json()).toMatchObject({ error: { code: "STALE_VERSION" } });
    }
    const winner = await latest.json();
    expect((await pool.query("SELECT id, base_version FROM match_previews WHERE trip_id=$1", [tripId])).rows)
      .toEqual([{ id: winner.previewId, base_version: version + 2 }]);
    // Count every request and every directed cell across all three versions.
    expect(stub.calls.map(({ body }) => [body.sources, body.targets])).toEqual([
      [[waypoint(driver)], [waypoint(pickup)]],
      [[waypoint(driver), waypoint(pickup)], [waypoint(venue)]],
    ]);
    expect(winner.estimate).toMatchObject({ origins: { fetched: 3 }, requests: [] });
    expect(winner.optimal).toMatchObject({ matchedCount: 1, totalCost: 231 });
  } finally {
    release.open();
    admission.mockRestore();
    restorePublish();
    await Promise.allSettled(requests);
  }
});

test("ISSUE-078: a zero-seat successor retains settled legs before the old preview is released", async () => {
  const reached = barrier();
  const release = barrier();
  const restore = __setPublishBarrier(async () => {
    restore(); // gate only the first publisher, after both matrix responses
    reached.open();
    await release.reached;
  });
  const { version } = (await pool.query("SELECT version FROM trips WHERE id=$1", [tripId])).rows[0];
  const setSeats = (baseVersion: number, seatCapacity: number) =>
    editDriver(pool, tripId, firstDriver, randomUUID(), { baseVersion, seatCapacity });
  const storedLegs = async (previewId: string) =>
    (await pool.query("SELECT evidence->'legs' AS legs FROM match_previews WHERE trip_id=$1 AND id=$2",
      [tripId, previewId])).rows[0].legs;

  const old = preview();
  try {
    await reached.reached;
    expect(stub.calls).toHaveLength(2);
    expect((await setSeats(version, 0)).httpStatus).toBe(200);
    process.env.GROUPRIDE_ADDRESS_PROVIDER = "off";
    const empty = await preview();
    expect(empty.status).toBe(200);
    const dormant = await empty.json();
    expect(dormant).toMatchObject({
      optimal: { matchedCount: 0 },
      estimate: { legs: { required: 0, reused: 0, fetched: 0, local: 0 }, observedFrom: null, observedTo: null },
    });
    const retained = await storedLegs(dormant.previewId);
    expect(retained.map((leg: { seconds: number }) => leg.seconds).sort()).toEqual([346.75, 403.25, 519.5]);
    release.open();
    expect((await old).status).toBe(409);

    expect((await setSeats(version + 1, 2)).httpStatus).toBe(200);
    const resumed = await preview();
    expect(resumed.status).toBe(200);
    const winner = await resumed.json();
    expect(winner).toMatchObject({
      optimal: { matchedCount: 1, totalCost: 231 },
      estimate: { legs: { required: 3, reused: 3, fetched: 0, local: 0 } },
    });
    expect(await storedLegs(winner.previewId)).toEqual(retained.map((leg: Leg) => ({ ...leg, origin: "trip" }))); // includes endpoints and observation timestamps
    expect(stub.calls).toHaveLength(2);
    expect((await pool.query("SELECT base_version FROM match_previews WHERE trip_id=$1 ORDER BY base_version",
      [tripId])).rows).toEqual([{ base_version: version + 1 }, { base_version: version + 2 }]);
  } finally {
    release.open();
    restore();
    await old;
  }
});

test.each([0, 1])("ISSUE-080: covered publisher %i wins with all dormant legs after the routing holder exits", async (winner) => {
  const gates = Array.from({ length: 3 }, () => ({ ready: barrier(), release: barrier() }));
  let arrivals = 0;
  const restore = __setPublishBarrier(async () => {
    const gate = gates[arrivals++];
    if (gate) {
      gate.ready.open();
      await gate.release.reached;
    }
  });
  const { version } = (await pool.query("SELECT version FROM trips WHERE id=$1", [tripId])).rows[0];
  const setSeats = (baseVersion: number, seatCapacity: number) =>
    editDriver(pool, tripId, firstDriver, randomUUID(), { baseVersion, seatCapacity });
  const old = preview();
  const peers: Promise<Response>[] = [];
  try {
    await gates[0].ready.reached;
    expect(stub.calls).toHaveLength(2);
    expect((await setSeats(version, 0)).httpStatus).toBe(200);
    process.env.GROUPRIDE_ADDRESS_PROVIDER = "off";
    peers.push(preview());
    await gates[1].ready.reached;
    gates[0].release.open();
    expect((await old).status).toBe(409);
    peers.push(preview());
    await gates[2].ready.reached;

    gates[1 + winner].release.open();
    const first = await peers[winner];
    expect(first.status).toBe(200);
    const saved = await first.json();
    gates[2 - winner].release.open();
    const other = await peers[1 - winner];
    expect(other.status).toBe(200);
    expect(await other.json()).toEqual(saved);
    expect(saved).toMatchObject({ baseVersion: version + 1, optimal: { matchedCount: 0 }, estimate: { legs: { required: 0 } } });
    const { rows } = await pool.query("SELECT id, evidence->'legs' AS legs FROM match_previews WHERE trip_id=$1", [tripId]);
    expect(rows.map(row => row.id)).toEqual([saved.previewId]);
    expect(rows[0].legs.map((leg: Leg) => leg.seconds).sort()).toEqual([346.75, 403.25, 519.5]);

    expect((await setSeats(version + 1, 2)).httpStatus).toBe(200);
    const resumed = await preview();
    expect(resumed.status).toBe(200);
    const result = await resumed.json();
    expect(result).toMatchObject({ optimal: { matchedCount: 1, totalCost: 231 }, estimate: { legs: { reused: 3, fetched: 0 } } });
    const stored = await pool.query("SELECT evidence->'legs' AS legs FROM match_previews WHERE id=$1", [result.previewId]);
    expect(stored.rows[0].legs).toEqual(rows[0].legs.map((leg: Leg) => ({ ...leg, origin: "trip" })));
    expect(stub.calls).toHaveLength(2);
  } finally {
    for (const gate of gates) gate.release.open();
    restore();
    await Promise.allSettled([old, ...peers]);
  }
});

test("ISSUE-078: a covered preview retains a settled no-route while the venue batch is stalled", async () => {
  const stalled = barrier();
  stub.respondWith((res, body) => {
    if (stub.calls.length === 2) {
      res.writeHead(200).write("{");
      stalled.open();
    } else {
      const result = matrix(body);
      result.sources_to_targets[0][0].time = null;
      res.end(JSON.stringify(result));
    }
  });
  const { version } = (await pool.query("SELECT version FROM trips WHERE id=$1", [tripId])).rows[0];
  const old = preview();
  await stalled.reached;
  expect((await editDriver(pool, tripId, firstDriver, randomUUID(), { baseVersion: version, seatCapacity: 0 })).httpStatus).toBe(200);
  const empty = await preview();
  expect(empty.status).toBe(200);
  expect((await old).status).toBe(409);
  const { evidence } = (await pool.query("SELECT evidence FROM match_previews WHERE trip_id=$1", [tripId])).rows[0];
  expect(evidence.legs).toEqual([{
    from: coordinateKey(evidence.drivers[0].location), to: coordinateKey(evidence.passengers[0].location),
    seconds: null, source: "provider", origin: "fetched", observedAt: expect.any(String),
  }]);
  expect(stub.calls).toHaveLength(2);
});

test.each(["valid", "corrupt"])("ISSUE-078: covered handoff respects %s stored evidence", async (kind) => {
  const prior = await (await preview()).json();
  const { evidence } = (await pool.query("SELECT evidence FROM match_previews WHERE id=$1", [prior.previewId])).rows[0];
  if (kind === "corrupt") {
    const admin = createPool(SETUP, 1);
    try { await admin.query("UPDATE match_previews SET evidence='{}'::jsonb WHERE id=$1", [prior.previewId]); }
    finally { await admin.end(); }
  }

  // Stage distinguishable observations for the same endpoints in an older permit.
  const old = (await permits.acquireRouting(tripId, prior.baseVersion, routingPolicyFor("geoapify"), new PreviewDeadline()))!;
  const points = [evidence.venue, evidence.drivers[0].location, evidence.passengers[0].location] as AddressPoint[];
  const ids = new Map(points.map(point => [coordinateKey(point), point.id]));
  for (const leg of evidence.legs as Leg[]) {
    const from = ids.get(leg.from)!;
    const to = ids.get(leg.to)!;
    old.settled.set(legKey(from, to), { ...leg, from, to, seconds: 99 });
  }
  try {
    // Canceling removes both driver legs from the retention set. The valid
    // stored pickup→venue wins over the staged one. A corrupt candidate means cold.
    expect((await editDriver(pool, tripId, firstDriver, randomUUID(), { baseVersion: prior.baseVersion, active: false })).httpStatus).toBe(200);
    const result = await preview();
    expect(result.status).toBe(200);
    const { previewId } = await result.json();
    const { legs } = (await pool.query("SELECT evidence->'legs' AS legs FROM match_previews WHERE id=$1", [previewId])).rows[0];
    expect(legs).toEqual(kind === "corrupt" ? [] : evidence.legs
      .filter((leg: Leg) => leg.from === coordinateKey(evidence.passengers[0].location))
      .map((leg: Leg) => ({ ...leg, origin: "trip" })));
    expect(stub.calls).toHaveLength(2);
  } finally { old.release(); }
});

test.each<[string | undefined, string | null, number?]>([
  ["7", "7"],
  ["0", "0"],
  ["-1", null],
  ["1.5", null],
  ["Sun, 06 Nov 1994 08:49:37 GMT", "7"],
  ["Fri, 01 Jan 9999 00:00:07 GMT", "7", Date.UTC(9999, 0, 1)],
  ["Sat, 01 Jan 10000 00:00:07 GMT", null],
  ["Sunday, 06-Nov-94 08:49:37 GMT", "7"],
  ["Sun Nov  6 08:49:37 1994", "7"],
  ["Sun Nov 06 08:49:37 1994", "7"],
  ["Saturday, 01-Jan-50 00:00:07 GMT", "7", Date.UTC(2050, 0, 1)],
  ["Friday, 01-Jan-00 00:00:02 GMT", "7", Date.UTC(2099, 11, 31, 23, 59, 55)],
  // At exactly fifty years the future instant is accepted. One second later the year resolves to 1950.
  ["Saturday, 01-Jan-50 00:00:00 GMT", "1577923200", Date.UTC(2000, 0, 1)],
  ["Sunday, 01-Jan-50 00:00:01 GMT", "0", Date.UTC(2000, 0, 1)],
  ["Saturday, 01-Jan-50 00:00:01 GMT", null, Date.UTC(2000, 0, 1)],
  ["Mon Nov 06 08:49:37 1994", null],
  ["Sun Nov 6 08:49:37 1994", null],
  ["unavailable", null],
  [undefined, null],
])("ISSUE-077/079: temporary provider 503 with Retry-After %s", async (hint, expected, now = Date.UTC(1994, 10, 6, 8, 49, 30)) => {
  stub.respondWith((res, body) => {
    if (stub.calls.length === 1) res.end(JSON.stringify(matrix(body)));
    else res.writeHead(503, hint === undefined ? {} : { "retry-after": hint }).end();
  });
  // Fix the receive time for HTTP dates while keeping real I/O and deadline timers.
  const clock = vi.spyOn(Date, "now").mockReturnValue(now);
  let res: Response;
  try { res = await preview(); } finally { clock.mockRestore(); }
  expect(res.status).toBe(503);
  expect(await res.json()).toMatchObject({ error: { code: "ROUTING_UNAVAILABLE" } });
  expect(res.headers.get("retry-after")).toBe(expected);
  expect(stub.calls).toHaveLength(2);
  expect((await pool.query("SELECT id FROM match_previews WHERE trip_id=$1", [tripId])).rowCount).toBe(0);
});

test("ISSUE-081: a five-digit IMF year on a 429 uses only the fallback cooldown", async () => {
  stub.respondWith((res, body) => {
    if (stub.calls.length === 1) res.writeHead(429, { "retry-after": "Sat, 01 Jan 10000 00:00:07 GMT" }).end();
    else res.end(JSON.stringify(matrix(body)));
  });
  const now = vi.spyOn(performance, "now").mockReturnValue(1000);
  try {
    const failed = await preview();
    expect(failed.status).toBe(503);
    expect(await failed.json()).toMatchObject({ error: { code: "ROUTING_QUOTA" } });
    expect(failed.headers.get("retry-after")).toBeNull();
    now.mockReturnValue(1999);
    const cooling = await preview();
    expect(cooling.status).toBe(503);
    expect(cooling.headers.get("retry-after")).toBe("1");
    expect(stub.calls).toHaveLength(1);
    now.mockReturnValue(2000);
    expect((await preview()).status).toBe(200);
    expect(stub.calls).toHaveLength(3);
  } finally { now.mockRestore(); }
});

test("L-14: same-version peer is busy, successor waits for settlement and keeps only pickup→venue", async () => {
  // Seed Y dormant before any preview. Its location is distinct from X's.
  const second = spots("replacement", 1, 40)[0];
  const { id: secondId } = (await pool.query(
    `INSERT INTO drivers(trip_id,name,seat_capacity,location_mode,location,max_detour_minutes)
     SELECT trip_id,'Y',0,'address',location || $2::jsonb,max_detour_minutes
     FROM drivers WHERE id=$1 RETURNING id`,
    [firstDriver, { id: randomUUID(), providerRef: second.ref, lon: second.lon, lat: second.lat }],
  )).rows[0];
  const oldComplete = barrier();
  const notice = barrier();
  const settle = barrier();
  const adapter = geoapifyRoutingAdapter({ endpoint: stub.endpoint, apiKey: "stub", limit: new GeoapifyRateLimit() });
  let workloads = 0;
  let peak = 0;
  let first = true;
  __setRoutingAdapterForTests({ ...adapter, async fetchLegs(pairs, request) {
    workloads++;
    peak = Math.max(peak, workloads);
    try {
      const cells = await adapter.fetchLegs(pairs, request);
      if (first) {
        first = false;
        request.signal!.addEventListener("abort", notice.open, { once: true });
        oldComplete.open();
        await settle.reached; // model late completion after the transport's validated batches
      }
      return cells;
    } finally { workloads--; }
  } });
  const old = preview();
  try {
    await oldComplete.reached;
    const busy = await preview();
    expect(busy.status).toBe(429);
    expect(await busy.json()).toMatchObject({ error: { code: "PREVIEW_BUSY" } });
    expect(stub.calls).toHaveLength(2);
    const oldVersion = (await pool.query("SELECT version FROM trips WHERE id=$1", [tripId])).rows[0].version;
    const cancel = await editDriver(pool, tripId, firstDriver, randomUUID(), { baseVersion: oldVersion, active: false });
    expect(cancel.httpStatus).toBe(200);
    const activate = await editDriver(pool, tripId, secondId, randomUUID(), { baseVersion: oldVersion + 1, seatCapacity: 1 });
    expect(activate.httpStatus).toBe(200);
    const newer = preview();
    await notice.reached;
    expect(stub.calls).toHaveLength(2);
    settle.open();
    expect((await old).status).toBe(409);
    const result = (await newer)!;
    expect(result.status).toBe(200);
    const winner = await result.json();
    expect(winner.estimate.legs).toMatchObject({ required: 3, reused: 0, fetched: 3 });
    expect(peak).toBe(1);
    expect(stub.calls.slice(2).map((call) => [call.body.sources, call.body.targets])).toEqual([
      [[waypoint(second)], [waypoint(pickup)]], [[waypoint(second)], [waypoint(venue)]],
    ]);
    const rows = (await pool.query("SELECT evidence,base_version FROM match_previews WHERE trip_id=$1", [tripId])).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0].base_version).toBe(oldVersion + 2);
    const x = (await pool.query("SELECT location->>'id' AS id FROM drivers WHERE id=$1", [firstDriver])).rows[0].id;
    expect(JSON.stringify(rows[0].evidence)).not.toContain(x);
    expect(await (await preview()).json()).toEqual(winner);
    expect(stub.calls).toHaveLength(4);
  } finally { settle.open(); }
});

test("L-15: two fixture computations with different times return the one stored winner", async () => {
  process.env.GROUPRIDE_ADDRESS_PROVIDER = "fixture";
  const fixtureTrip = await createSyntheticTrip(pool, venue);
  await addSyntheticDriver(pool, fixtureTrip, "D", driver, 1);
  await addSyntheticPassenger(pool, fixtureTrip, "P", pickup);
  const ready = barrier();
  const release = barrier();
  let count = 0;
  __setRoutingAdapterForTests({
    provider: "fixture", policyId: "fixture/race",
    async fetchLegs(pairs) {
      const time = ++count * 60;
      return pairs.map(() => time);
    },
  });
  const restore = __setPublishBarrier(async () => {
    if (count === 2) ready.open();
    await release.reached;
  });
  try {
    const a = publishPreview(pool, fixtureTrip);
    const b = publishPreview(pool, fixtureTrip);
    await ready.reached;
    release.open();
    const [left, right] = await Promise.all([a, b]);
    expect(left.body).toEqual(right.body);
    expect([60, 120]).toContain(left.body.optimal.totalCost);
    expect((await pool.query("SELECT id FROM match_previews WHERE trip_id=$1", [fixtureTrip])).rowCount).toBe(1);
  } finally { release.open(); restore(); }
});

test("L-15: roster edit during a live batch prevents stale publication", async () => {
  const started = barrier();
  const release = barrier();
  stub.respondWith((res, body) => {
    started.open();
    void release.reached.then(() => res.end(JSON.stringify(matrix(body))));
  });
  const old = preview();
  try {
    await started.reached;
    const { version } = (await pool.query("SELECT version FROM trips WHERE id=$1", [tripId])).rows[0];
    expect((await editDriver(pool, tripId, firstDriver, randomUUID(), { baseVersion: version, seatCapacity: 2 })).httpStatus).toBe(200);
    release.open();
    const response = await old;
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: { code: "STALE_VERSION", currentVersion: version + 1 } });
    expect((await pool.query("SELECT id FROM match_previews WHERE trip_id=$1", [tripId])).rowCount).toBe(0);
  } finally { release.open(); }
});

test.each(["pool", "trip lock"])("L-16: routing and blocked %s share one deadline and the pool recovers", async (block) => {
  const only = createPool(APP, 1);
  const upstream = barrier();
  const release = barrier();
  stub.respondWith((res, body) => {
    if (stub.calls.length === 2) {
      upstream.open();
      void release.reached.then(() => res.end(JSON.stringify(matrix(body))));
    } else res.end(JSON.stringify(matrix(body)));
  });
  const blocked = await pool.connect();
  let occupying;
  try {
    const start = performance.now();
    const pending = runPreview(() => publishPreview(only, tripId, new PreviewDeadline(900)));
    await upstream.reached;
    if (block === "pool") occupying = await only.connect();
    else {
      await blocked.query("BEGIN");
      await blocked.query("SELECT id FROM trips WHERE id=$1 FOR UPDATE", [tripId]);
    }
    await delay(450); // consume budget at a known barrier, with the blocker already held
    release.open();
    const res = await pending;
    expect(res.status).toBe(503);
    expect(performance.now() - start).toBeLessThan(1200);
    expect((await pool.query("SELECT id FROM match_previews WHERE trip_id=$1", [tripId])).rowCount).toBe(0);
    await blocked.query("ROLLBACK");
    occupying?.release();
    occupying = undefined;
    expect((await publishPreview(only, tripId)).httpStatus).toBe(200);
    expect(only.idleCount).toBe(only.totalCount);
  } finally {
    release.open();
    occupying?.release();
    blocked.release(true);
    await only.end();
  }
});

test("L-16: retry after a lost publication acknowledgement finds the committed winner", async () => {
  let injected = false;
  const restore = __setTransactionCommitFaultHook(async (client) => {
    if ((await client.query("SHOW transaction_read_only")).rows[0].transaction_read_only !== "off") return;
    const real = client.query.bind(client);
    // A real COMMIT followed by an injected missing acknowledgement in this client.
    client.query = (async (sql: string, values?: unknown[]) => {
      const result = await real(sql, values);
      if (sql === "COMMIT") {
        injected = true;
        throw new Error("acknowledgement unavailable");
      }
      return result;
    }) as typeof client.query;
  });
  try { expect((await preview()).status).toBe(503); } finally { restore(); }
  expect(injected).toBe(true);
  const rows = (await pool.query("SELECT id FROM match_previews WHERE trip_id=$1", [tripId])).rows;
  expect(rows).toHaveLength(1);
  expect(await (await preview()).json()).toMatchObject({ previewId: rows[0].id });
  expect(stub.calls).toHaveLength(2);
});

test("L-14: a new version aborts a stalled body and reuses the earlier validated no-route batch", async () => {
  const stalled = barrier();
  const closed = barrier();
  stub.respondWith((res, body) => {
    const result = matrix(body);
    if (stub.calls.length === 1) result.sources_to_targets[0][0].time = null;
    if (stub.calls.length === 2) {
      res.once("close", closed.open);
      res.writeHead(200).write("{");
      stalled.open();
    } else res.end(JSON.stringify(result));
  });
  const old = preview();
  await stalled.reached;
  const { version } = (await pool.query("SELECT version FROM trips WHERE id=$1", [tripId])).rows[0];
  expect((await editDriver(pool, tripId, firstDriver, randomUUID(), { baseVersion: version, seatCapacity: 2 })).httpStatus).toBe(200);
  const replacement = preview();
  expect((await old).status).toBe(409);
  await closed.reached;
  const result = await replacement;
  expect(result.status).toBe(200);
  expect(await result.json()).toMatchObject({
    estimate: { legs: { required: 3, reused: 0, fetched: 3 } },
    optimal: { matchedCount: 0 },
  });
  expect(stub.calls.map((call) => call.body.targets)).toEqual([[waypoint(pickup)], [waypoint(venue)], [waypoint(venue)]]);
  const rows = (await pool.query("SELECT base_version FROM match_previews WHERE trip_id=$1", [tripId])).rows;
  expect(rows).toEqual([{ base_version: version + 1 }]);
});

async function pinToGeoapify(id: string) {
  const admin = createPool(SETUP, 1);
  try {
    await admin.query("UPDATE trips SET venue_location=venue_location || $2::jsonb WHERE id=$1",
      [id, { provider: "geoapify" }]);
    await admin.query("UPDATE drivers SET location=location || $2::jsonb WHERE trip_id=$1", [id, { provider: "geoapify" }]);
    await admin.query("UPDATE ride_requests SET location=location || $2::jsonb WHERE trip_id=$1", [id, { provider: "geoapify" }]);
  } finally { await admin.end(); }
}

async function sameCoordinatesTrip() {
  process.env.GROUPRIDE_ADDRESS_PROVIDER = "fixture";
  try {
    const id = await createSyntheticTrip(pool, venue);
    await addSyntheticDriver(pool, id, "D", driver, 1);
    await addSyntheticPassenger(pool, id, "P", pickup);
    await pinToGeoapify(id);
    return id;
  } finally {
    process.env.GROUPRIDE_ADDRESS_PROVIDER = "geoapify";
  }
}

test("SC-06: a confirmed no-route stays trip-local and is queried again on another trip", async () => {
  await pinToGeoapify(tripId);
  const next = await sameCoordinatesTrip();
  stub.respondWith((res, body) => {
    const result = matrix(body);
    if (stub.calls.length === 1) result.sources_to_targets[0][0].time = null;
    res.end(JSON.stringify(result));
  });
  expect((await publishPreview(pool, tripId)).body.optimal.matchedCount).toBe(0);
  expect((await pool.query("SELECT 1 FROM travel_times")).rowCount).toBe(0);
  const warmed = await publishPreview(pool, next);
  expect(warmed.body).toMatchObject({ optimal: { matchedCount: 1 }, estimate: { legs: { reused: 0, fetched: 3 } } });
  expect(stub.calls.map(call => call.body.targets)).toEqual([[waypoint(pickup)], [waypoint(venue)], [waypoint(pickup)], [waypoint(venue)]]);
});

test("ISSUE-123: a pickup at the venue shares a directed observation on cold and cached previews", async () => {
  await pinToGeoapify(tripId);
  const admin = createPool(SETUP, 1);
  try {
    await admin.query("UPDATE ride_requests SET location=location || $2::jsonb WHERE trip_id=$1",
      [tripId, { lon: venue.lon, lat: venue.lat }]);
  } finally { await admin.end(); }
  // A second request for the same cell would create a 1,000-second difference.
  stub.respondWith((res, body) => {
    const result = matrix(body);
    if (stub.calls.length === 1) result.sources_to_targets[0][0].time = 1519.5;
    res.end(JSON.stringify(result));
  });
  const cold = await publishPreview(pool, tripId);
  const warm = await publishPreview(pool, tripId);
  for (const preview of [cold, warm]) expect(preview.body.optimal).toMatchObject({ matchedCount: 1, totalCost: 0 });
  expect(stub.calls).toHaveLength(1);
  expect(stub.calls[0].body).toMatchObject({ sources: [waypoint(driver)], targets: [waypoint(venue)] });
  const { rows } = await pool.query("SELECT evidence->'legs' AS legs FROM match_previews WHERE id=$1", [cold.body.previewId]);
  const legs = (rows[0].legs as Leg[]).filter(leg => leg.source === "provider");
  expect(legs).toMatchObject([{
    from: coordinateKey(driver),
    to: coordinateKey(venue),
    seconds: 1519.5, observedAt: expect.any(String),
  }]);
});

test("SC-04 / ISSUE-131: a pickup at the venue keeps the 181-credit baseline", async () => {
  const starts = spots("baseline-driver", 20, 300);
  const pickups = spots("baseline-pickup", 16, 400);
  const admin = createPool(SETUP, 1);
  const telemetrySpy = vi.spyOn(telemetry, "recordPreview");
  try {
    process.env.GROUPRIDE_ADDRESS_PROVIDER = "fixture";
    const id = await createSyntheticTrip(pool, venue);
    const drivers = [];
    for (const [index, spot] of starts.slice(0, 13).entries()) {
      drivers.push(await addSyntheticDriver(pool, id, `Driver ${index + 1}`, spot, 1));
    }
    const temporary = await addSyntheticPassenger(pool, id, "Temporary pickup", pickups[0]);
    const version = async () => (await pool.query<{ version: number }>(
      "SELECT version FROM trips WHERE id=$1", [id],
    )).rows[0].version;
    const seats = async (driverId: string, seatCapacity: number) => {
      const result = await editDriver(pool, id, driverId, randomUUID(), { baseVersion: await version(), seatCapacity });
      expect(result.httpStatus).toBe(200);
    };
    const switchToFixture = async () => {
      process.env.GROUPRIDE_ADDRESS_PROVIDER = "fixture";
      await admin.query("UPDATE trips SET venue_location=venue_location || $2::jsonb WHERE id=$1",
        [id, { provider: "fixture" }]);
    };
    const route = async () => {
      await pinToGeoapify(id);
      process.env.GROUPRIDE_ADDRESS_PROVIDER = "geoapify";
      const result = await publishPreview(pool, id);
      await switchToFixture();
      return result;
    };
    stub.respondWith((res, body) => {
      const response = matrix(body);
      for (const row of response.sources_to_targets) for (const cell of row) cell.time = 60;
      res.end(JSON.stringify(response));
    });
    await route();
    for (const driverId of drivers.slice(0, 7)) await seats(driverId, 0);
    const reselected = await addSyntheticPassenger(pool, id, "Reselected pickup", pickups[1]);
    await route();
    for (const driverId of drivers.slice(7)) await seats(driverId, 0);
    for (const [index, spot] of starts.slice(13, 19).entries()) {
      await addSyntheticDriver(pool, id, `Driver ${index + 14}`, spot, 1);
    }
    for (const [index, spot] of pickups.slice(2, 15).entries()) {
      await addSyntheticPassenger(pool, id, `Pickup ${index + 1}`, spot);
    }
    await route();
    expect((await editRequest(pool, id, temporary, randomUUID(), { baseVersion: await version(), active: false })).httpStatus).toBe(200);
    expect((await editRequest(pool, id, reselected, randomUUID(), {
      baseVersion: await version(),
      details: { name: "Reselected pickup", pickupSelectionToken: await mint(pool, "pickup", id, pickups[1]) },
    })).httpStatus).toBe(200);
    const atVenue = await addSyntheticPassenger(pool, id, "At the venue", venue);
    await addSyntheticPassenger(pool, id, "Another pickup", pickups[15]);
    const newestDriver = await addSyntheticDriver(pool, id, "Driver 20", starts[19], 1);
    for (const driverId of drivers) await seats(driverId, 1);

    await pinToGeoapify(id);
    process.env.GROUPRIDE_ADDRESS_PROVIDER = "geoapify";
    // Overlapping physical cells in P0 return different values. The pickup
    // and direct leg must both keep the first observation.
    stub.calls.length = 0;
    stub.respondWith((res, body) => {
      const response = matrix(body);
      for (const row of response.sources_to_targets) for (const cell of row) cell.time = body.targets.length === 1 ? 180 : 60;
      res.end(JSON.stringify(response));
    });
    const result = await publishPreview(pool, id);
    const shapes = stub.calls.map(({ body }) => [body.sources.length, body.targets.length]);
    expect([...shapes].sort(([a], [b]) => b - a)).toEqual([[14, 16], [6, 3], [3, 1]]);
    const credits = shapes.reduce((sum, [s, t]) => sum + Math.max(s, t) * Math.min(s, t, 10), 0);
    expect(credits).toBe(181);
    expect(telemetrySpy).toHaveBeenLastCalledWith(expect.objectContaining({
      matrix: { plan: "P0", requests: shapes, cells: 245, predictedBaseCredits: credits },
    }));
    const { evidence } = (await pool.query("SELECT evidence FROM match_previews WHERE id=$1", [result.body.previewId])).rows[0];
    const start = coordinateKey(evidence.drivers.find((entry: { id: string }) => entry.id === newestDriver).location);
    const pickupCoordinate = coordinateKey(evidence.passengers.find((entry: { id: string }) => entry.id === atVenue).location);
    expect(pickupCoordinate).toBe(coordinateKey(evidence.venue));
    const colocated = (evidence.legs as Leg[]).filter(leg => leg.from === start && leg.to === pickupCoordinate);
    expect(colocated).toMatchObject([{ seconds: 60, observedAt: expect.any(String) }]);
    expect((await commitPreview(pool, id, randomUUID(), { previewId: result.body.previewId })).httpStatus).toBe(200);
    expect(await getTripSnapshot(pool, id)).toMatchObject({ totals: {
      matched: result.body.optimal.matchedCount, totalCost: result.body.optimal.totalCost,
    } });
  } finally {
    telemetrySpy.mockRestore();
    vi.unstubAllEnvs();
    await admin.end();
  }
});

test.each([false, true])("SC-04 / ISSUE-132: a coordinate handoff preserves the 182-credit baseline (intermediate: %s)", async overlap => {
  const starts = spots("handoff-driver", 14, 540);
  const pickups = spots("handoff-pickup", 24, 560);
  const admin = createPool(SETUP, 1);
  const recording = vi.spyOn(telemetry, "recordPreview");
  const oldVenue = barrier();
  const middleFirst = barrier();
  let phase: "initial" | "old" | "middle" | "final" = "initial";
  let old: Promise<Response> | undefined;
  let middle: Promise<Response> | undefined;
  try {
    process.env.GROUPRIDE_ADDRESS_PROVIDER = "fixture";
    const id = await createSyntheticTrip(pool, venue);
    const drivers = [];
    for (const [index, spot] of starts.slice(0, 12).entries()) {
      drivers.push(await addSyntheticDriver(pool, id, `Driver ${index + 1}`, spot, 1));
    }
    for (const [index, spot] of pickups.slice(0, 12).entries()) {
      await addSyntheticPassenger(pool, id, `Pickup ${index + 1}`, spot);
    }
    const version = async () => (await pool.query<{ version: number }>(
      "SELECT version FROM trips WHERE id=$1", [id],
    )).rows[0].version;
    const seats = async (driverId: string, seatCapacity: number) => {
      expect((await editDriver(pool, id, driverId, randomUUID(), {
        baseVersion: await version(), seatCapacity,
      })).httpStatus).toBe(200);
    };
    const switchToFixture = async () => {
      process.env.GROUPRIDE_ADDRESS_PROVIDER = "fixture";
      await admin.query("UPDATE trips SET venue_location=venue_location || $2::jsonb WHERE id=$1",
        [id, { provider: "fixture" }]);
    };
    const startLive = async () => {
      await pinToGeoapify(id);
      process.env.GROUPRIDE_ADDRESS_PROVIDER = "geoapify";
    };
    stub.respondWith((res, body) => {
      if (phase === "old" && body.targets.some(target => JSON.stringify(target) === JSON.stringify(waypoint(venue)))) {
        oldVenue.open();
        return;
      }
      if (phase === "middle") {
        middleFirst.open();
        return;
      }
      const response = matrix(body);
      for (const row of response.sources_to_targets) for (const cell of row) cell.time = 120;
      res.end(JSON.stringify(response));
    });
    await startLive();
    await publishPreview(pool, id);
    await switchToFixture();
    for (const driverId of drivers.slice(0, 6)) await seats(driverId, 0);
    const rider = await addSyntheticPassenger(pool, id, "Reselected pickup", pickups[12]);
    await startLive();
    phase = "old";
    const oldAt = stub.calls.length;
    old = runPreview(() => publishPreview(pool, id));
    await oldVenue.reached;
    expect(stub.calls.slice(oldAt).map(({ body }) => [body.sources.length, body.targets.length])).toEqual([[6, 1], [1, 1]]);
    await switchToFixture();
    expect((await editRequest(pool, id, rider, randomUUID(), {
      baseVersion: await version(),
      details: { name: "Reselected pickup", pickupSelectionToken: await mint(pool, "pickup", id, pickups[12]) },
    })).httpStatus).toBe(200);
    for (const driverId of drivers.slice(0, 6)) await seats(driverId, 1);
    for (const [index, spot] of starts.slice(12).entries()) {
      await addSyntheticDriver(pool, id, `Driver ${index + 13}`, spot, 1);
    }
    for (const [index, spot] of pickups.slice(13).entries()) {
      await addSyntheticPassenger(pool, id, `Pickup ${index + 14}`, spot);
    }
    await startLive();
    if (overlap) {
      phase = "middle";
      middle = runPreview(() => publishPreview(pool, id));
      await middleFirst.reached;
    }
    await seats(drivers[0], 2);
    phase = "final";
    const finalAt = stub.calls.length;
    const result = await publishPreview(pool, id);
    for (const superseded of [old, middle]) {
      if (superseded) {
        const response = await superseded;
        expect(response.status).toBe(409);
        expect(await response.json()).toMatchObject({ error: { code: "STALE_VERSION" } });
      }
    }
    const shapes = stub.calls.slice(finalAt).map(({ body }) => [body.sources.length, body.targets.length]);
    const credits = shapes.reduce((sum, [s, t]) => sum + Math.max(s, t) * Math.min(s, t, 10), 0);
    expect(credits).toBe(182);
    expect([...shapes].sort(([a], [b]) => b - a)).toEqual([[14, 1], [12, 12], [2, 24]]);
    expect(recording).toHaveBeenLastCalledWith(expect.objectContaining({
      matrix: { plan: "P0", requests: shapes, cells: 206, predictedBaseCredits: 182 },
    }));
    expect(result.body.optimal).toMatchObject({ matchedCount: 15, totalCost: 1800 });
    expect(result.body.estimate?.legs.reused).toBe(168); // The six handed-off copies retain fetched provenance.
    expect((await commitPreview(pool, id, randomUUID(), { previewId: result.body.previewId })).httpStatus).toBe(200);
    expect(await getTripSnapshot(pool, id)).toMatchObject({ totals: { matched: 15, totalCost: 1800 } });
  } finally {
    await admin.end();
    await Promise.allSettled([old, middle]);
    recording.mockRestore();
    vi.unstubAllEnvs();
  }
});

test("ISSUE-125: an in-flight preview hands off completed estimates to a co-located rider", async () => {
  const computed = barrier();
  const release = barrier();
  let first = true;
  const restore = __setPublishBarrier(async () => {
    if (!first) return;
    first = false;
    computed.open();
    await release.reached;
  });
  const observe = vi.spyOn(permits, "observeVersion");
  const old = preview();
  let next: Promise<Response> | undefined;
  try {
    await computed.reached;
    const admin = createPool(SETUP, 1);
    try {
      await admin.query("UPDATE trips SET venue_location=venue_location || '{\"provider\":\"fixture\"}'::jsonb WHERE id=$1", [tripId]);
      process.env.GROUPRIDE_ADDRESS_PROVIDER = "fixture";
      await addSyntheticPassenger(pool, tripId, "Co-located rider", pickup);
      await pinToGeoapify(tripId);
    } finally {
      process.env.GROUPRIDE_ADDRESS_PROVIDER = "geoapify";
      await admin.end();
    }
    const { version } = (await pool.query("SELECT version FROM trips WHERE id=$1", [tripId])).rows[0];
    next = preview();
    await expect.poll(() => observe.mock.calls.some(([id, observed]) => id === tripId && observed === version)).toBe(true);
    release.open();
    expect((await old).status).toBe(409);
    const response = await next;
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result.optimal).toMatchObject({ matchedCount: 1, totalCost: 231 });
    expect((await pool.query("SELECT summary FROM match_previews WHERE id=$1", [result.previewId])).rows[0].summary)
      .toMatchObject({ origins: { fetched: 5 }, requests: [] });
    expect(stub.calls).toHaveLength(2);
  } finally {
    release.open();
    restore();
    observe.mockRestore();
    await Promise.allSettled([old, next]);
  }
});

test("ISSUE-126: a proved preview publishes with 240 ms left", async () => {
  const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
  const restore = __setPublishBarrier(async () => { clock.mockReturnValue(10_760); });
  try {
    const response = await runPreview(() => publishPreview(pool, tripId, new PreviewDeadline()));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ optimal: { matchedCount: 1, totalCost: 231 } });
    expect(stub.calls).toHaveLength(2);
  } finally {
    restore();
    clock.mockRestore();
  }
});

test("SC-16: five fetched logical legs save and reload from three physical cells", async () => {
  process.env.GROUPRIDE_ADDRESS_PROVIDER = "fixture";
  const id = await createSyntheticTrip(pool, venue);
  await addSyntheticDriver(pool, id, "Driver", driver, 2);
  await addSyntheticPassenger(pool, id, "First", pickup);
  await addSyntheticPassenger(pool, id, "Second", pickup);
  await pinToGeoapify(id);
  process.env.GROUPRIDE_ADDRESS_PROVIDER = "geoapify";
  const { body } = await publishPreview(pool, id);
  const shapes = stub.calls.map(({ body }) => [body.sources.length, body.targets.length]);
  expect(shapes).toEqual([[1, 1], [2, 1]]);
  expect(body.estimate).toMatchObject({ origins: { fetched: 5, trip: 0, store: 0, local: 0 },
    requests: shapes, predictedBaseCredits: 3 });
  expect((await commitPreview(pool, id, randomUUID(), { previewId: body.previewId })).httpStatus).toBe(200);
  expect(await getTripSnapshot(pool, id)).toMatchObject({ estimate: body.estimate, totals: { matched: 2, totalCost: 231 },
    stopCharges: [{ cost: 231, passengerIds: [expect.any(String), expect.any(String)] }] });
});

// Optional SC-13 measurement on the same real service, database and counting loopback as SC-04.
test("ISSUE-134/136: fresh and stored previews credit the provider and distinct address sources once", async () => {
  await pool.query("UPDATE trips SET venue_location=venue_location || $2::jsonb WHERE id=$1",
    [tripId, { attribution: "Fictional venue survey" }]);
  await pool.query("UPDATE drivers SET location=location || $2::jsonb WHERE trip_id=$1",
    [tripId, { attribution: "© OpenStreetMap contributors" }]);
  await pool.query("UPDATE ride_requests SET location=location || $2::jsonb WHERE trip_id=$1",
    [tripId, { attribution: "Fictional pickup survey" }]);

  const owner = await preview();
  const visitor = await runPreview(() => publishPreview(pool, tripId));
  expect([owner.status, visitor.status]).toEqual([200, 200]);
  const first = await owner.json();
  const stored = await visitor.json();
  const credits = "Powered by Geoapify · © OpenStreetMap contributors · Fictional venue survey · Fictional pickup survey";
  expect(first).toMatchObject({ attribution: credits, estimate: expect.any(Object) });
  expect(stored).toEqual(first);
  expect(stub.calls).toHaveLength(2);
});
