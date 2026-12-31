import { spawnSync } from "node:child_process";
import loadHighs from "highs";
import { afterAll, expect, test, vi } from "vitest";
import { fixture, seededRandom, workload } from "../../scripts/shared-pickup/fixtures.ts";
import { SharedPickupRunner } from "../../src/matching/shared-pickup/runner.ts";
import { solveSharedPickup, type SharedPickupInput, type SharedPickupPlan } from "../../src/matching/shared-pickup/solve.ts";

const runner = new SharedPickupRunner();
afterAll(() => runner.close());
const deadline = () => performance.now() + 10_000;

async function solve(input: SharedPickupInput) {
  const attempt = await runner.submit("oracle", input, deadline());
  if (!attempt.admitted || attempt.reply.result.kind !== "optimal") {
    throw new Error(`Missing proof: ${JSON.stringify(attempt)}`);
  }
  return attempt.reply.result;
}

/** Exhaustively choose a driver or no seat for each individual rider. */
function oracle(input: SharedPickupInput) {
  const riders = input.stops.flatMap(stop => stop.passengerIds.map(() => stop.id));
  const seats = input.drivers.map(driver => driver.seatCapacity);
  let best = { matchedCount: -1, totalCost: Infinity };
  const used = input.drivers.map(() => new Set<string>());
  function visit(i: number, matchedCount: number, totalCost: number) {
    if (i === riders.length) {
      if (matchedCount > best.matchedCount || (matchedCount === best.matchedCount && totalCost < best.totalCost)) {
        best = { matchedCount, totalCost };
      }
      return;
    }
    visit(i + 1, matchedCount, totalCost);
    const stopId = riders[i];
    input.drivers.forEach((driver, d) => {
      if (!seats[d]) return;
      const edge = input.edges.find(edge => edge.driverId === driver.id && edge.stopId === stopId);
      if (!edge) return;
      const alreadyUsed = used[d].has(stopId);
      seats[d]--;
      used[d].add(stopId);
      visit(i + 1, matchedCount + 1, totalCost + (alreadyUsed ? 0 : edge.cost));
      if (!alreadyUsed) used[d].delete(stopId);
      seats[d]++;
    });
  }
  visit(0, 0, 0);
  return best;
}

function validateCharges(input: SharedPickupInput, plan: SharedPickupPlan) {
  const charges = input.edges.filter(edge => plan.assignments.some(assignment =>
    assignment.driverId === edge.driverId &&
    input.stops.find(stop => stop.id === edge.stopId)!.passengerIds.includes(assignment.passengerId)));
  expect(plan.charges).toEqual(charges);
  expect(plan.totalCost).toBe(charges.reduce((sum, charge) => sum + charge.cost, 0));
}

test("known optimum is proved by HiGHS, with one charge for two riders", async () => {
  const shared = fixture([2, 1], [2], d => d === 0 ? 240 : 180);
  const optimum = await solve(shared);
  expect(optimum).toMatchObject({ method: "highs", modelStatus: 7, lowerBound: 240,
    plan: { matchedCount: 2, totalCost: 240 } });
  validateCharges(shared, optimum.plan);
  const split = await solve(fixture([1, 1], [2], d => d === 0 ? 240 : 180));
  expect(split.plan).toMatchObject({ matchedCount: 2, totalCost: 420 });
  expect(split.plan.charges).toHaveLength(2);
});

test("100 seeded small cases agree with an exhaustive individual-assignment oracle", async () => {
  for (let seed = 0; seed < 100; seed++) {
    const random = seededRandom(seed);
    const seats = Array.from({ length: 1 + random(4) }, () => random(4));
    const sizes = Array.from({ length: 1 + random(3) }, () => 1 + random(2));
    const input = fixture(seats, sizes, () => random(5) === 0 ? undefined : random(5) * 60);
    const { plan } = await solve(input);
    expect(plan, `seed ${seed}`).toMatchObject(oracle(input));
    validateCharges(input, plan);
  }
});

test("full cars and full stops of mixed capacities agree with the exhaustive oracle", async () => {
  for (const seats of [[2, 3], [1, 2, 2]]) {
    const input = fixture(seats, [2, 3], (driver, stop) => [[1, 3], [2, 7], [6, 1]][driver][stop]);
    const { plan } = await solve(input);
    expect(plan).toMatchObject(oracle(input));
    expect(plan.matchedCount).toBe(5);
    validateCharges(input, plan);
  }
});

test("distinct stops use flow, and canonical ordering stabilizes tied shared solutions", async () => {
  const distinct = await solve(fixture([1, 2], [1, 1, 1], d => d * 60));
  expect(distinct).toMatchObject({ method: "flow", plan: { matchedCount: 3, totalCost: 120 } });

  const input = fixture([2, 2, 1], [2, 2], () => 0);
  const first = await solve(input);
  const reordered = await solve({ drivers: [...input.drivers].reverse(),
    stops: [...input.stops].reverse().map(stop => ({ ...stop, passengerIds: [...stop.passengerIds].reverse() })),
    edges: [...input.edges].reverse() });
  expect(first).toEqual(reordered);
  expect(first.plan).toMatchObject({ matchedCount: 4, totalCost: 0 });
  expect(first.plan.assignments).toHaveLength(4);
  validateCharges(input, first.plan);
});

test("admission is bounded and deadline cancellation allows a fresh worker to finish queued work", async () => {
  const input = workload("near-ties", 1);
  expect(await runner.submit("expired", input, performance.now() + 1_000))
    .toMatchObject({ admitted: false, reason: "deadline" });
  const cold = new SharedPickupRunner();
  const small = fixture([2], [2], () => 60);
  let pending: ReturnType<SharedPickupRunner["submit"]>[];
  try {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      pending = [
        cold.submit("timed", input, performance.now() + 1_020),
        cold.submit("timed", input, deadline()),
        cold.submit("queued-a", small, deadline()),
        cold.submit("queued-b", small, deadline()),
        cold.submit("overflow", small, deadline()),
      ];
      // The parent timer fires before any worker response can reach the handler.
      vi.advanceTimersByTime(21);
    } finally {
      vi.useRealTimers();
    }
    const [interrupted, duplicate, first, second, overflow] = await Promise.all(pending);
    expect(interrupted).toMatchObject({ admitted: true, cancelled: true, reply: { result: { kind: "timeout" } } });
    expect(duplicate).toMatchObject({ admitted: false, reason: "same-trip" });
    expect(overflow).toMatchObject({ admitted: false, reason: "queue-full" });
    for (const attempt of [first, second]) {
      expect(attempt).toMatchObject({ admitted: true, reply: { result: { kind: "optimal", plan: { matchedCount: 2, totalCost: 60 } } } });
    }
  } finally {
    await cold.close();
  }
});

test("ISSUE-154: exact shared-origin solutions split the five cheapest stops", async () => {
  const originalCosts = [7177, 7195, 8246, 7955];
  for (const [seed, originalCost] of originalCosts.entries()) {
    const input = workload("shared-origin", seed);
    expect(input.drivers.map(driver => driver.seatCapacity)).toEqual([
      ...Array(10).fill(2), ...Array(10).fill(3),
    ]);
    expect(input.stops.map(stop => stop.passengerIds.length)).toEqual(Array(25).fill(2));
    const prices = input.stops.map(stop => {
      const costs = input.edges.filter(edge => edge.stopId === stop.id).map(edge => edge.cost);
      expect(costs).toEqual(Array(20).fill(costs[0]));
      return costs[0];
    }).sort((a, b) => a - b);
    // Every three-seat car requires at least two different stops. Five splits
    // suffice by giving each of the ten three-seat cars a pair and one rider.
    const expected = [...prices, ...prices.slice(0, 5)].reduce((a, b) => a + b, 0);
    expect(expected).toBe(originalCost);
    const result = await solve(input);
    expect(result).toMatchObject({ method: "highs", lowerBound: expected,
      plan: { matchedCount: 50, totalCost: expected } });
    expect(result.plan.charges).toHaveLength(30);
    validateCharges(input, result.plan);
  }
});

test("ISSUE-156: initialized HiGHS returns native time-limit status and no plan", async () => {
  const highs = await loadHighs();
  const result = solveSharedPickup(highs, workload("shared-origin", 0), performance.now() + 3_000, 0);
  expect(result).toEqual({ kind: "timeout", modelStatus: 13 });
});

test("aborting a running preview frees its worker for a different trip", async () => {
  const runner = new SharedPickupRunner();
  const controller = new AbortController();
  try {
    const cancelled = runner.submit("abort", workload("tight", 0), deadline(), controller.signal);
    const waiting = runner.submit("next", fixture([2], [2], () => 60), deadline());
    controller.abort();
    expect(await cancelled).toMatchObject({ admitted: true, cancelled: true, reply: { result: { kind: "timeout" } } });
    expect(await waiting).toMatchObject({ admitted: true, reply: { result: { kind: "optimal", plan: { totalCost: 60 } } } });
  } finally {
    await runner.close();
  }
});

test("ISSUE-155: the benchmark reports later families and retry costs before exiting 1 on a failed gate", () => {
  const runner = new URL("../../src/matching/shared-pickup/runner.ts", import.meta.url).href;
  const fixtures = new URL("../../scripts/shared-pickup/fixtures.ts", import.meta.url).href;
  const benchmark = new URL("../../scripts/eval-shared-pickup.ts", import.meta.url).href;
  const run = spawnSync(process.execPath, ["--input-type=module", "--eval", `
    import { SharedPickupRunner } from ${JSON.stringify(runner)};
    import { workload } from ${JSON.stringify(fixtures)};
    const scheduled = SharedPickupRunner.prototype.submit;
    const fail = JSON.stringify(workload("shared-origin", 0));
    const slow = JSON.stringify(workload("near-ties", 0));
    SharedPickupRunner.prototype.submit = async function (trip, input, deadline) {
      if (trip === "fixture" && JSON.stringify(input) === fail) {
        return { admitted: true, ms: 3000, worker: "cold", cancelled: true, reply: { result: { kind: "timeout" } } };
      }
      const result = await scheduled.call(this, trip, input, deadline);
      return trip === "fixture" && JSON.stringify(input) === slow ? { ...result, ms: 2500 } : result;
    };
    process.argv = [process.execPath, "scripts/eval-shared-pickup.ts", "1"];
    await import(${JSON.stringify(benchmark)});
  `], { encoding: "utf8", timeout: 20_000 });
  expect(run.status, run.stderr).toBe(1);
  expect(run.stdout, run.stderr).toContain("shared-origin");
  const report = run.stdout.trim().split("\n").map(line => JSON.parse(line));
  expect(report).toEqual(expect.arrayContaining([
    expect.objectContaining({ family: "shared-origin", thresholdMet: false, total: expect.objectContaining({ timeouts: 1 }) }),
    expect.objectContaining({ family: "near-ties", thresholdMet: false, total: expect.objectContaining({ verified: 1 }) }),
    expect.objectContaining({ family: "distinct", thresholdMet: true }),
    expect.objectContaining({ family: "contention" }),
    expect.objectContaining({ modeledRouting: expect.any(Object), liveRequests: 0 }),
  ]));
  const failedFamilies = report.filter(row => row.thresholdMet === false).map(row => row.family);
  expect(report.at(-1)).toEqual({ gatePassed: false, failedFamilies });
});
