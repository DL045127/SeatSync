import { AddressEvidenceError, legKey, type DirectedPair, type Leg } from "../matching/address.ts";
import { coordinateKey } from "../routing/matrix.ts";

export function coordinatePairKey({ from, to }: DirectedPair): string {
  return legKey(coordinateKey(from), coordinateKey(to));
}

/** Resolve the earliest observation before current-roster retention removes any old IDs. */
export function earliestCoordinateLegs(pairs: Iterable<{ pair: DirectedPair; leg: Leg }>): Map<string, Leg> {
  const winners = new Map<string, Leg>();
  const atTime = new Map<string, number | null>();
  for (const { pair, leg } of pairs) {
    const key = coordinatePairKey(pair);
    const timeKey = legKey(key, leg.observedAt ?? "");
    if (atTime.has(timeKey) && atTime.get(timeKey) !== leg.seconds) {
      throw new AddressEvidenceError("One coordinate pair has conflicting observations at the same time.");
    }
    atTime.set(timeKey, leg.seconds);
    const previous = winners.get(key);
    if (!previous || (leg.observedAt ?? "") < (previous.observedAt ?? "")) winners.set(key, leg);
  }
  return winners;
}
