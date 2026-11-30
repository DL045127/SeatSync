// Checkpoint 4 uses the real preview route, PostgreSQL, and the Geoapify adapter
// with an explicitly local HTTP endpoint and fictional times.
import { arch, cpus, platform, release } from "node:os";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Pool } from "pg";
import { families, workload, workloadDigest, type Family } from "../../scripts/shared-pickup/fixtures.ts";
import { POST } from "../../src/app/api/trips/[tripId]/match/preview/route.ts";
import { __resetAppPoolForTests, createPool } from "../../src/db/pool.ts";
import { SharedPickupRunner } from "../../src/matching/shared-pickup/runner.ts";
import type { SharedPickupInput } from "../../src/matching/shared-pickup/solve.ts";
import { geoapifyRoutingAdapter, GeoapifyRateLimit } from "../../src/routing/geoapify.ts";
import { __setRoutingAdapterForTests } from "../../src/routing/index.ts";
import type { PreviewResponse } from "../../src/trips/preview.ts";
import * as telemetry from "../../src/trips/preview-telemetry.ts";
import * as permits from "../../src/trips/routing-permit.ts";
import { workspaceCookie } from "../../src/workspaces/service.ts";
import {
  APP, SETUP, addSyntheticDriver, addSyntheticPassenger, createSyntheticTrip, resetTestDatabase,
  spots, useFixtureEnvironment, type FixtureEnv, type Spot,
} from "./helpers/address.ts";
import { startMatrixStub, type MatrixRequest } from "./helpers/matrix-loopback.ts";
import { ownerSecret } from "./helpers/workspace.ts";

const [venue] = spots("checkpoint-4-venue", 1, 100);
const origins = spots("checkpoint-4-start", 20, 130);
const pickups = spots("checkpoint-4-pickup", 50, 160);
const pointKey = (spot: Spot) => JSON.stringify([spot.lon, spot.lat]);

let env: FixtureEnv;
let pool: Pool;
let setupPool: Pool;
let stub: Awaited<ReturnType<typeof startMatrixStub>>;

beforeEach(async () => {
  env = useFixtureEnvironment();
  // Keep the live trip-only policy even though the loopback test adapter can
  // opt into the fixture workspace store for the separate reuse suites.
  vi.stubEnv("GROUPRIDE_TRAVEL_TIMES_MAX_AGE_DAYS", "0");
  await resetTestDatabase();
  pool = createPool(APP, 4);
  setupPool = createPool(SETUP, 1);
  stub = await startMatrixStub(res => { res.writeHead(500).end(); });
  installAdapter();
});

afterEach(async () => {
  vi.restoreAllMocks();
  __setRoutingAdapterForTests(undefined);
  await __resetAppPoolForTests();
  await stub?.close();
  await pool?.end();
  await setupPool?.end();
  env?.dispose();
  vi.unstubAllEnvs();
});

function installAdapter() {
  __setRoutingAdapterForTests(geoapifyRoutingAdapter({
    apiKey: "checkpoint-4-stub", endpoint: stub.endpoint, limit: new GeoapifyRateLimit(),
  }));
}

async function createRoster() {
  process.env.GROUPRIDE_ADDRESS_PROVIDER = "fixture";
  const id = await createSyntheticTrip(pool, venue);
  const driverIds: string[] = [];
  const riderIds: string[] = [];
  for (const point of origins) driverIds.push(await addSyntheticDriver(pool, id, point.ref, point, 2, 15));
  for (const point of pickups) riderIds.push(await addSyntheticPassenger(pool, id, point.ref, point));
  await pool.query("UPDATE trips SET venue_location=venue_location || '{\"provider\":\"geoapify\"}' WHERE id=$1", [id]);
  process.env.GROUPRIDE_ADDRESS_PROVIDER = "geoapify";
  return { id, driverIds: driverIds.sort(), riderIds: riderIds.sort() };
}

async function installWorkload(roster: Awaited<ReturnType<typeof createRoster>>, input: SharedPickupInput,
  sharedOrigin: boolean, control?: "no-route" | "zero-cost") {
  const starts = sharedOrigin ? origins.map(() => origins[0]) : origins;
  const riderPoints = input.stops.flatMap((stop, index) => stop.passengerIds.map(() => pickups[index]));
  const coords = ({ lon, lat }: Spot) => ({ lon, lat, provider: "geoapify" });
  // Reuse the disposable roster slots across seeds and preserve the fixture's
  // ordering. No samples save a plan or reuse another sample's frozen evidence.
  await setupPool.query("DELETE FROM match_previews WHERE trip_id=$1", [roster.id]);
  await pool.query(`UPDATE drivers d SET seat_capacity=x.seats, location=d.location || x.point
    FROM unnest($2::uuid[], $3::int[], $4::jsonb[]) AS x(id,seats,point) WHERE d.trip_id=$1 AND d.id=x.id`,
  [roster.id, roster.driverIds, input.drivers.map(driver => driver.seatCapacity), starts.map(coords)]);
  await pool.query(`UPDATE ride_requests r SET location=r.location || x.point
    FROM unnest($2::uuid[], $3::jsonb[]) AS x(id,point) WHERE r.trip_id=$1 AND r.id=x.id`,
  [roster.id, roster.riderIds, riderPoints.map(coords)]);

  const startByPoint = new Map(starts.map((point, index) => [pointKey(point), input.drivers[index].id]));
  const stopByPoint = new Map(input.stops.map((stop, index) => [pointKey(pickups[index]), stop.id]));
  const costs = new Map(input.edges.map(edge => [JSON.stringify([edge.driverId, edge.stopId]), edge.cost]));
  const venueKey = pointKey(venue);
  stub.respondWith((res, body) => {
    const sources_to_targets = body.sources.map((from, i) => body.targets.map((to, j) => {
      const start = startByPoint.get(JSON.stringify(from.location));
      const target = JSON.stringify(to.location);
      const cost = costs.get(JSON.stringify([start, stopByPoint.get(target)]));
      const time = target === venueKey ? start ? 1200 : 600
        : control === "no-route" || cost === undefined ? null : 600 + (control === "zero-cost" ? 0 : cost);
      return { source_index: i, target_index: j, time };
    }));
    res.end(JSON.stringify({ sources_to_targets }));
  });
}

async function preview(tripId: string) {
  const url = `http://127.0.0.1:3100/api/trips/${tripId}/match/preview`;
  const request = new Request(url, { method: "POST",
    headers: { host: "127.0.0.1:3100", cookie: `${workspaceCookie}=${ownerSecret(tripId)}` } });
  const start = performance.now();
  const response = await POST(request, { params: Promise.resolve({ tripId }) });
  const body = await response.json() as PreviewResponse["body"] & { error?: { code: string } };
  return { status: response.status, ms: performance.now() - start, body };
}

function dispatches(calls: readonly { body: MatrixRequest }[], seen = new Set<string>()) {
  const requests: [number, number][] = [];
  const before = seen.size;
  let repeatedCells = 0;
  let predictedBaseCredits = 0;
  for (const { body: { sources, targets } } of calls) {
    requests.push([sources.length, targets.length]);
    predictedBaseCredits += Math.max(sources.length, targets.length) * Math.min(sources.length, targets.length, 10);
    for (const from of sources) for (const to of targets) {
      const cell = JSON.stringify([from.location, to.location]);
      if (seen.has(cell)) repeatedCells++;
      seen.add(cell);
    }
  }
  return { requests, uniqueCells: seen.size - before, repeatedCells, predictedBaseCredits };
}

function barrier() {
  let open!: () => void;
  const reached = new Promise<void>(resolve => { open = resolve; });
  return { reached, open };
}

test("SP4: count actual cold timeout and retry dispatches with and without trip-local handoff", async () => {
  const roster = await createRoster();
  const input = workload("shared-origin", 0);
  // Distinct driver starts keep the retry workload at the 295-credit shape.
  await installWorkload(roster, input, false);
  const coldShape = { requests: [[20, 25], [45, 1]], uniqueCells: 545, repeatedCells: 0, predictedBaseCredits: 295 };
  const control = await preview(roster.id);
  expect(control.status).toBe(200);
  expect(control.body.optimal).toMatchObject({ matchedCount: 50, totalCost: 7177 }); // five cheapest splits, checkpoint 1
  const controlDispatch = dispatches(stub.calls);
  expect(controlDispatch).toEqual(coldShape);
  expect(control.body.estimate).toMatchObject({ requests: coldShape.requests, predictedBaseCredits: 295 });

  const cases = [];
  for (const retained of [true, false]) {
    await installWorkload(roster, input, false);
    installAdapter();
    stub.calls.length = 0;
    const matching = barrier();
    const expire = barrier();
    const nextLookup = barrier();
    const proceed = barrier();
    const submit = SharedPickupRunner.prototype.submit;
    const timeout = vi.spyOn(SharedPickupRunner.prototype, "submit").mockImplementationOnce(async function (
      this: SharedPickupRunner, tripId, problem, _previewEnd, signal,
    ) {
      matching.open();
      await expire.reached;
      // Exercise the real parent timeout after the real loopback batches.
      // Advance only the timer scheduler so the worker cannot win the race.
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      let attempt;
      try {
        attempt = submit.call(this, tripId, problem, performance.now() + 1_020, signal);
        vi.advanceTimersByTime(21);
      } finally { vi.useRealTimers(); }
      const result = await attempt;
      expect(result).toMatchObject({ admitted: true, cancelled: true, reply: { result: { kind: "timeout" } } });
      return result;
    });
    const acquire = permits.acquireRouting;
    const admission = vi.spyOn(permits, "acquireRouting");
    const first = preview(roster.id);
    let retry: ReturnType<typeof preview> | undefined;
    try {
      await Promise.race([matching.reached, first.then(() => { throw new Error("Preview ended before reaching matching."); })]);
      expect(dispatches(stub.calls)).toEqual(coldShape);
      if (retained) {
        admission.mockImplementationOnce(async (...args) => {
          // Its snapshot has already joined the trip's lookup group. Pause
          // outside the transaction until the failed holder releases its cells.
          nextLookup.open();
          await proceed.reached;
          return acquire(...args);
        });
        retry = preview(roster.id);
        await Promise.race([nextLookup.reached, retry.then(() => { throw new Error("Retry ended before handoff."); })]);
      }
      expire.open();
      const failed = await first;
      expect(failed).toMatchObject({ status: 503, body: { error: { code: "MATCHING_UNAVAILABLE" } } });
      expect(failed.body.previewId).toBeUndefined();
      expect((await pool.query("SELECT 1 FROM match_previews WHERE trip_id=$1", [roster.id])).rowCount).toBe(0);
      const seen = new Set<string>();
      const failedDispatch = dispatches(stub.calls, seen);
      const retryFrom = stub.calls.length;
      proceed.open();
      const recovered = await (retry ?? preview(roster.id));
      expect(recovered.status).toBe(200);
      expect(recovered.body.optimal).toMatchObject({ matchedCount: 50, totalCost: 7177 });
      expect((await pool.query("SELECT id FROM match_previews WHERE trip_id=$1", [roster.id])).rows)
        .toEqual([{ id: recovered.body.previewId }]);
      expect((await pool.query("SELECT 1 FROM travel_times")).rowCount).toBe(0);
      const retryDispatch = dispatches(stub.calls.slice(retryFrom), seen);
      expect(retryDispatch).toEqual(retained
        ? { requests: [], uniqueCells: 0, repeatedCells: 0, predictedBaseCredits: 0 }
        : { ...coldShape, uniqueCells: 0, repeatedCells: 545 });
      expect(recovered.body.estimate).toMatchObject({
        requests: retryDispatch.requests, predictedBaseCredits: retryDispatch.predictedBaseCredits,
      });
      cases.push({ retained, failed: failedDispatch, retry: retryDispatch,
        combinedCredits: failedDispatch.predictedBaseCredits + retryDispatch.predictedBaseCredits });
    } finally {
      expire.open();
      proceed.open();
      await Promise.allSettled([first, retry]);
      admission.mockRestore();
      timeout.mockRestore();
    }
  }
  process.stdout.write(JSON.stringify({ checkpoint: 4, operation: "retry", control: controlDispatch, cases, liveRequests: 0 }) + "\n");
});

type Objective = { matchedCount: number; totalCost: number };
type Reference = Objective & { family: Family; seed: number; digest: string };

const referenceFile = new URL("../../eval/shared-pickup-reference-objectives.jsonl", import.meta.url);
const referenceRows = readFileSync(referenceFile, "utf8").trim().split("\n").map(line => JSON.parse(line) as Reference);
const references = new Map(referenceRows.map(row => [`${row.family}:${row.seed}`, row]));
if (references.size !== 700 || referenceRows.length !== references.size) throw new Error("Expected 700 unique reference objectives.");

function seededObjective(input: SharedPickupInput, family: Family, seed: number): Objective {
  const row = references.get(`${family}:${seed}`);
  if (!row || row.digest !== workloadDigest(input) ||
    !Number.isSafeInteger(row.matchedCount) || row.matchedCount < 0 || row.matchedCount > 50 ||
    !Number.isSafeInteger(row.totalCost) || row.totalCost < 0) {
    throw new Error(`Missing, invalid or stale reference objective for ${family} seed ${seed}.`);
  }
  return { matchedCount: row.matchedCount, totalCost: row.totalCost };
}

async function measureSeed(roster: Awaited<ReturnType<typeof createRoster>>,
  record: ReturnType<typeof recordPreviewCalls>, input: SharedPickupInput, expected: Objective,
  family: Family, seed: number, control?: "no-route" | "zero-cost") {
  await installWorkload(roster, input, family === "shared-origin", control);
  installAdapter();
  record.mockClear();
  stub.calls.length = 0;
  const result = await preview(roster.id);
  // The timed Preview call is complete. Compare objectives without requiring
  // the application and reference to choose the same tied assignment.
  const plan = result.body.optimal;
  const observed = plan ? { matchedCount: plan.matchedCount, totalCost: plan.totalCost } : null;
  const objectivesMatch = observed?.matchedCount === expected.matchedCount && observed.totalCost === expected.totalCost;
  const events = record.mock.calls.map(([event]) => event);
  const routed = dispatches(stub.calls);
  const verified = result.status === 200 && objectivesMatch && events.length === 1 && !events[0].cacheHit
    && events[0].matcherMs !== null && result.body.estimate !== undefined && "predictedBaseCredits" in result.body.estimate
    && result.body.estimate.predictedBaseCredits === routed.predictedBaseCredits && routed.uniqueCells > 0;
  return { seed, verified, expected, observed, objectivesMatch, status: result.status,
    error: result.body.error?.code, ms: result.ms, matcherMs: events[0]?.matcherMs ?? null,
    requests: routed.requests, predictedBaseCredits: routed.predictedBaseCredits };
}

const recordPreviewCalls = () => vi.spyOn(telemetry, "recordPreview");

test("ISSUE-162: distinct seed 0 requires the independently proved 3,007-second optimum", async () => {
  const roster = await createRoster();
  const input = workload("distinct", 0);
  const expected = seededObjective(input, "distinct", 0);
  expect(expected).toEqual({ matchedCount: 50, totalCost: 3007 });
  const sample = await measureSeed(roster, recordPreviewCalls(), input, expected, "distinct", 0);
  expect(sample).toMatchObject({ status: 200, observed: expected, verified: true });
});

test.each([
  { control: "no-route", matchedCount: 0 },
  { control: "zero-cost", matchedCount: 50 },
] as const)("ISSUE-161: the $control response fails verification even with HTTP 200", async ({ control, matchedCount }) => {
  const roster = await createRoster();
  const input = workload("distinct", 0);
  const expected = seededObjective(input, "distinct", 0);
  expect(expected.matchedCount).toBe(50);
  expect(expected.totalCost).toBeGreaterThan(0);
  const sample = await measureSeed(roster, recordPreviewCalls(), input, expected, "distinct", 0, control);
  expect(sample).toMatchObject({ status: 200, observed: { matchedCount, totalCost: 0 },
    objectivesMatch: false, verified: false });
});

const mode = process.env.GROUPRIDE_MEASURE_SHARED_PICKUP;
if (mode === "1" || mode === "no-route" || mode === "distinct") {
  test("SP4: integrated deadline and objectives for seeded workloads", async () => {
    const control = mode === "no-route" ? mode : undefined;
    const selectedFamilies = control ? ["tight"] as const : mode === "distinct" ? ["distinct"] as const : families;
    const fixtures = selectedFamilies.map(family => ({
      family,
      seeds: Array.from({ length: 100 }, (_, seed) => {
        const input = workload(family, seed);
        return { seed, input, expected: seededObjective(input, family, seed) };
      }),
    }));
    const roster = await createRoster();
    const record = recordPreviewCalls();
    const reports = [];
    for (const { family, seeds } of fixtures) {
      const samples = [];
      for (const { seed, input, expected } of seeds) {
        samples.push(await measureSeed(roster, record, input, expected, family, seed, control));
      }
      const percentile = (values: number[], p: number) => values.sort((a, b) => a - b)[Math.ceil(values.length * p) - 1];
      const elapsed = samples.map(sample => sample.ms);
      const matching = samples.map(sample => sample.matcherMs ?? 3_000);
      const summary = {
        verified: samples.filter(sample => sample.verified).length,
        objectiveMismatches: samples.filter(sample => sample.status === 200 && !sample.objectivesMatch).length,
        matchingP95Ms: percentile(matching, .95),
        p95Ms: percentile(elapsed, .95), p99Ms: percentile(elapsed, .99), worstMs: percentile(elapsed, 1),
      };
      reports.push({ family, ...summary });
      process.stdout.write(JSON.stringify({ checkpoint: 4, operation: "latency", family, control,
        node: process.version, platform: platform(), release: release(), arch: arch(), cpu: cpus()[0]?.model,
        summary, samples }) + "\n");
    }
    for (const report of reports) {
      expect(report.objectiveMismatches, `${report.family} successful responses with incorrect objectives`).toBe(0);
      expect(report.verified, report.family).toBeGreaterThanOrEqual(99);
      expect(report.matchingP95Ms, report.family).toBeLessThanOrEqual(2_000);
      expect(report.p95Ms, report.family).toBeLessThanOrEqual(9_000);
      expect(report.worstMs, report.family).toBeLessThan(10_000);
    }
  }, 360_000);
}
