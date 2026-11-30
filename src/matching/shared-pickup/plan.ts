import { coordinateKey, type AddressPoint, type AddressRoster } from "../address.ts";
import { assertFeasible } from "../validate.ts";
import { asciiLess, edgeKey, type MatchInput, type MatchingResult, type SharedPickupResult, type StopCharge } from "../types.ts";
import type { SharedPickupInput } from "./solve.ts";

export function sharedPickupStops(passengers: readonly {
  id: string;
  active: boolean;
  location: Pick<AddressPoint, "lon" | "lat">;
}[]) {
  const groups = new Map<string, string[]>();
  for (const { id, location, active } of passengers) {
    if (!active) continue;
    const key = coordinateKey(location);
    const group = groups.get(key);
    if (group) group.push(id);
    else groups.set(key, [id]);
  }
  const stops = [...groups.values()].map(ids => {
    ids.sort(asciiLess);
    return { id: ids[0], passengerIds: ids };
  });
  const stopOf = new Map(stops.flatMap(stop => stop.passengerIds.map(id => [id, stop.id] as const)));
  return { stops, stopOf };
}

export function groupSharedPickups(roster: AddressRoster, input: MatchInput) {
  const { stops, stopOf } = sharedPickupStops(roster.passengers);
  const byStop = new Map<string, SharedPickupInput["edges"][number]>();
  for (const { driverId, passengerId, cost } of input.edges) {
    const stopId = stopOf.get(passengerId)!;
    const key = edgeKey(driverId, stopId);
    const earlier = byStop.get(key);
    if (earlier && earlier.cost !== cost) throw new Error("A shared stop has inconsistent detours.");
    byStop.set(key, { driverId, stopId, cost });
  }
  const problem: SharedPickupInput = { drivers: input.drivers, stops, edges: [...byStop.values()] };
  const sizes = new Map(stops.map(stop => [stop.id, stop.passengerIds.length]));
  const seats = new Map(problem.drivers.map(driver => [driver.id, driver.seatCapacity]));
  const requiresWorker = problem.edges.some(({ driverId, stopId }) => seats.get(driverId)! > 1 && sizes.get(stopId)! > 1);
  return { problem, stopOf, requiresWorker };
}

/** Price a feasible assignment from the projected evidence, independently of the optimizer's charge list. */
export function priceSharedPickups(
  input: MatchInput, stopOf: ReadonlyMap<string, string>, result: Omit<MatchingResult, "totalCost">,
): SharedPickupResult {
  const { assignments, unassignedPassengerIds, matchedCount } = result;
  assertFeasible(input, { assignments, unassignedPassengerIds, matchedCount,
    totalCost: assignments.reduce((sum, item) => sum + item.cost, 0) });
  const used = new Map<string, StopCharge>();
  for (const { driverId, passengerId, cost } of assignments) {
    const stopId = stopOf.get(passengerId)!;
    const key = edgeKey(driverId, stopId);
    const charge = used.get(key);
    if (charge) charge.passengerIds.push(passengerId);
    else used.set(key, { driverId, stopId, cost, passengerIds: [passengerId] });
  }
  const charges = [...used.values()].sort((a, b) => asciiLess(a.driverId, b.driverId) || asciiLess(a.stopId, b.stopId));
  for (const charge of charges) charge.passengerIds.sort(asciiLess);
  return { pricing: "shared-stop-v1", assignments, unassignedPassengerIds, matchedCount, charges,
    totalCost: charges.reduce((sum, charge) => sum + charge.cost, 0) };
}
