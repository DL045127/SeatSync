// Offline checkpoint 1. WebAssembly runs in a local Node worker. The credit
// scenario prices rectangles with the application planner and sends no requests.
import assert from "node:assert/strict";
import { arch, cpus, platform, release } from "node:os";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import loadHighs from "highs";
import { families, workload, fixture } from "./shared-pickup/fixtures.ts";
import { SharedPickupRunner } from "../src/matching/shared-pickup/runner.ts";
import { solveSharedPickup, solverOptions } from "../src/matching/shared-pickup/solve.ts";
import { coordinateKey, planMatrix } from "../src/routing/matrix.ts";
import type { AddressPoint } from "../src/matching/address.ts";

type Attempt = Awaited<ReturnType<SharedPickupRunner["submit"]>>;
const previewDeadline = () => performance.now() + 10_000;
const samples = Number(process.argv[2] ?? 100);
if (!Number.isSafeInteger(samples) || samples < 1 || samples > 10_000) {
  throw new Error("Pass a sample count from 1 to 10000.");
}

function summarize(attempts: Attempt[]) {
  const admitted = attempts.filter(attempt => attempt.admitted);
  const elapsed = admitted.map(attempt => attempt.ms).sort((a, b) => a - b);
  const percentile = (fraction: number) => elapsed[Math.ceil(elapsed.length * fraction) - 1] ?? null;
  const summarizeCount = (kind: string) => admitted.filter(attempt => attempt.reply.result.kind === kind).length;
  const proved = summarizeCount("optimal");
  return {
    admitted: admitted.length, refused: attempts.length - admitted.length,
    verified: proved, proofRate: admitted.length ? proved / admitted.length : null,
    timeouts: summarizeCount("timeout"), errors: summarizeCount("error"), unverified: summarizeCount("unverified"),
    cancellations: admitted.filter(attempt => attempt.cancelled).length,
    p95Ms: percentile(0.95), p99Ms: percentile(0.99), worstMs: percentile(1),
  };
}

const failedFamilies: string[] = [];
function checkThreshold(family: string, result: ReturnType<typeof summarize>) {
  const met = result.proofRate !== null && result.proofRate >= 0.99 &&
    result.p95Ms !== null && result.p95Ms <= 2_000;
  if (!met) failedFamilies.push(family);
  return met;
}

function priceRetry() {
  const point = (i: number): AddressPoint => ({ id: String(i), providerRef: String(i), lon: -98 + i / 1_000, lat: 30 });
  const venue = point(0);
  const drivers = Array.from({ length: 20 }, (_, i) => point(i + 1));
  const stops = Array.from({ length: 25 }, (_, i) => point(i + 21));
  const pairs = [
    ...drivers.flatMap(from => [...stops, venue].map(to => ({ from, to }))),
    ...stops.map(from => ({ from, to: venue })),
  ];
  const cold = planMatrix(pairs, pairs, pairs, venue);
  const warm = planMatrix(pairs, [], [], venue);
  const measure = ({ batches, prediction }: typeof cold, seen = new Set<string>()) => {
    let repeatedCells = 0;
    const before = seen.size;
    for (const batch of batches) {
      for (const from of batch.sources) {
        for (const to of batch.targets) {
          const key = JSON.stringify([from, to]);
          if (seen.has(key)) repeatedCells++;
          seen.add(key);
        }
      }
    }
    return { requests: prediction.requests, uniqueCells: seen.size - before, repeatedCells,
      predictedBaseCredits: prediction.predictedBaseCredits };
  };
  assert.equal(new Set(pairs.map(({ from, to }) => JSON.stringify([coordinateKey(from), coordinateKey(to)]))).size, 545);
  const seen = new Set<string>();
  const timedOut = measure(cold, seen);
  const retained = measure(warm, new Set(seen));
  const unavailable = measure(cold, new Set(seen));
  assert.equal(retained.requests.length, 0);
  return {
    successfulColdControl: measure(cold), timedOut,
    retryAllRetained: { ...retained, combinedCredits: timedOut.predictedBaseCredits + retained.predictedBaseCredits },
    retryNoneRetained: { ...unavailable, combinedCredits: timedOut.predictedBaseCredits + unavailable.predictedBaseCredits },
  };
}

const require = createRequire(import.meta.url);
const adapter = JSON.parse(readFileSync(new URL("../node_modules/highs/package.json", import.meta.url), "utf8")).version;
const probe = new SharedPickupRunner();
try {
  const known = await probe.submit("proof", fixture([2, 1], [2], d => d ? 180 : 240), previewDeadline());
  assert(known.admitted && "version" in known.reply && known.reply.result.kind === "optimal");
  assert.equal(known.reply.result.lowerBound, 240);
  await probe.close();
  const interruptionRunner = new SharedPickupRunner();
  const interrupted = await interruptionRunner.submit("interrupt", workload("near-ties", 90), performance.now() + 1_005)
    .finally(() => interruptionRunner.close());
  assert(interrupted.admitted && interrupted.reply.result.kind === "timeout");
  const highs = await loadHighs();
  const nativeInterrupted = solveSharedPickup(highs, workload("shared-origin", 0), performance.now() + 3_000, 0);
  assert.deepEqual(nativeInterrupted, { kind: "timeout", modelStatus: highs.constants.modelStatus.timeLimit });
  console.log(JSON.stringify({ node: process.version, platform: platform(), release: release(), arch: arch(),
    cpu: cpus()[0]?.model, logicalCpus: cpus().length, adapter, wasmPath: require.resolve("highs/runtime").split("/node_modules/").at(-1),
    solver: known.reply.version, settings: solverOptions, known, interrupted, nativeInterrupted,
    mode: samples >= 100 ? "checkpoint" : "smoke", samplesPerFamily: samples }));
} finally {
  await probe.close();
}

for (const family of families) {
  const attempts: Attempt[] = [];
  const cold: Attempt[] = [];
  let runner = new SharedPickupRunner();
  try {
    for (let seed = 0; seed < samples; seed++) {
      if (seed % 10 === 0) {
        await runner.close();
        runner = new SharedPickupRunner();
      }
      const result = await runner.submit("fixture", workload(family, seed), previewDeadline());
      assert(result.admitted);
      attempts.push(result);
      if (result.worker === "cold") cold.push(result);
    }
  } finally {
    await runner.close();
  }
  const total = summarize(attempts);
  console.log(JSON.stringify({ family, total, cold: summarize(cold),
    warm: summarize(attempts.filter(attempt => attempt.admitted && attempt.worker === "warm")),
    thresholdMet: checkThreshold(family, total) }));
}

const runner = new SharedPickupRunner();
try {
  const admitted: Attempt[] = [];
  const refused: Attempt[] = [];
  for (let seed = 0; seed < Math.ceil(samples / 2); seed++) {
    const input = workload("mixed", seed);
    const first = runner.submit("trip-a", input, previewDeadline());
    const sameTrip = runner.submit("trip-a", input, previewDeadline());
    const second = runner.submit("trip-b", workload("sparse", seed), previewDeadline());
    const [a, b, c] = await Promise.all([first, sameTrip, second]);
    assert(a.admitted && c.admitted && !b.admitted && b.reason === "same-trip");
    admitted.push(a, c);
    refused.push(b);
  }
  const result = summarize([...admitted, ...refused]);
  console.log(JSON.stringify({ family: "contention", ...result, sameTripRefusals: refused.length,
    thresholdMet: checkThreshold("contention", result) }));
} finally {
  await runner.close();
}
console.log(JSON.stringify({ modeledRouting: priceRetry(), liveRequests: 0 }));
console.log(JSON.stringify({ gatePassed: failedFamilies.length === 0, failedFamilies }));
if (failedFamilies.length) process.exitCode = 1;
