import { createHash } from "node:crypto";
import type { SharedPickupInput } from "../../src/matching/shared-pickup/solve.ts";

export function workloadDigest(input: SharedPickupInput): string {
  return createHash("sha256").update(JSON.stringify(input)).digest("hex");
}

const id = (value: number) => `00000000-0000-4000-8000-${String(value).padStart(12, "0")}`;

export function fixture(seats: readonly number[], sizes: readonly number[],
  cost: (driver: number, stop: number) => number | undefined): SharedPickupInput {
  const drivers = seats.map((seatCapacity, i) => ({ id: id(i + 1), seatCapacity }));
  let passenger = 1_000;
  const stops = sizes.map((size, i) => ({
    id: `stop-${String(i).padStart(2, "0")}`,
    passengerIds: Array.from({ length: size }, () => id(passenger++)),
  }));
  const edges = drivers.flatMap(({ id: driverId }, d) => stops.flatMap(({ id: stopId }, s) => {
    const value = cost(d, s);
    return value === undefined ? [] : [{ driverId, stopId, cost: value }];
  }));
  return { drivers, stops, edges };
}

export function seededRandom(seed: number) {
  let state = Math.imul(seed + 1, 0x9e3779b1) >>> 0;
  return (count: number) => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return Math.floor(state / 2 ** 32 * count);
  };
}

export const families = ["mixed", "crowded", "sparse", "tight", "shared-origin", "near-ties", "distinct"] as const;
export type Family = typeof families[number];

export function workload(family: Family, seed: number) {
  const random = seededRandom(seed);
  if (family === "shared-origin") {
    const prices = Array.from({ length: 25 }, () => 120 + random(300));
    return fixture(Array.from({ length: 20 }, (_, i) => i < 10 ? 2 : 3),
      prices.map(() => 2), (_, stop) => prices[stop]);
  }
  const sizes: number[] = [];
  for (let remaining = 50; remaining > 0;) {
    const size = family === "distinct" ? 1 : family === "crowded" ? 6 + random(5) : 1 + random(4);
    sizes.push(Math.min(size, remaining));
    remaining -= size;
  }
  const seats = Array.from({ length: 20 }, (_, i) =>
    family === "tight" ? (i < 10 ? 2 : 3) : 1 + random(8));
  return fixture(seats, sizes, () => {
    if (family === "sparse" && random(5) !== 0) return undefined;
    return family === "near-ties" ? 240 + random(2) : random(901);
  });
}
