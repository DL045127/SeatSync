import { identicalCoordinates, legKey, type AddressPoint, type AddressRoster, type DirectedPair, type Leg } from "../matching/address.ts";
import { coordinatePairKey, earliestCoordinateLegs } from "./coordinate-evidence.ts";
const idKey = ({ from, to }: DirectedPair) => legKey(from.id, to.id);
const pointKey = coordinatePairKey;

// Handoff maps share these leg objects until publication. Track the copied
// legs without changing the stored evidence schema or their public shape.
const coordinateCopies = new WeakSet<Leg>();

export function isCoordinateCopy(leg: Leg): boolean {
  return coordinateCopies.has(leg);
}

export function missingTravelPairs(required: readonly DirectedPair[], legs: ReadonlyMap<string, Leg>) {
  return required.filter(pair => !legs.has(idKey(pair)) && !identicalCoordinates(pair.from, pair.to));
}

/** Resolve the endpoints of settled handoff legs, which still carry their original IDs. */
export function settledCoordinateObservations(
  roster: AddressRoster, settled: ReadonlyMap<string, Leg>, historicalPoints: readonly AddressPoint[],
  covered: ReadonlyMap<string, Leg>,
) {
  const locations = new Map(historicalPoints.map(point => [point.id, point]));
  locations.set(roster.venue.id, roster.venue);
  for (const participant of [...roster.drivers, ...roster.passengers]) {
    locations.set(participant.location.id, participant.location);
  }
  const observations: Array<{ pair: DirectedPair; leg: Leg }> = [];
  for (const leg of settled.values()) {
    const from = locations.get(leg.from);
    const to = locations.get(leg.to);
    if (!from || !to) continue;
    const pair = { from, to };
    if (!covered.has(pointKey(pair))) observations.push({ pair, leg });
  }
  return earliestCoordinateLegs(observations);
}

/** Materialize one observation per physical cell under every retained logical ID pair. */
export function expandTripObservations(
  retained: readonly DirectedPair[], observations: ReadonlyMap<string, Leg>, original: ReadonlyMap<string, Leg>,
): Map<string, Leg> {
  const legs = new Map<string, Leg>();
  for (const pair of retained) {
    const observation = observations.get(coordinatePairKey(pair));
    if (!observation) continue;
    const key = idKey(pair);
    const leg = { ...observation, from: pair.from.id, to: pair.to.id };
    const ownLeg = original.get(key);
    if (!ownLeg || isCoordinateCopy(ownLeg)) coordinateCopies.add(leg);
    legs.set(key, leg);
  }
  return legs;
}
