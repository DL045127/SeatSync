import { families, workload, workloadDigest } from "./fixtures.ts";

for (const family of families) {
  for (let seed = 0; seed < 100; seed++) {
    const input = workload(family, seed);
    process.stdout.write(JSON.stringify({ family, seed, digest: workloadDigest(input), input }) + "\n");
  }
}
