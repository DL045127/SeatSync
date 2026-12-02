import { asciiLess, buildCostLookup, edgeKey, type Assignment, type MatchInput, type MatchingResult } from "./types.ts";
import { assertFeasible } from "./validate.ts";

export class PlanEditError extends Error {}

/** Apply one move to exactly the reviewed assignments, using server-projected costs. */
export function editAssignments(
  input: MatchInput,
  previous: MatchingResult,
  passengerId: string,
  driverId: string | null,
): MatchingResult {
  if (!input.passengers.some(p => p.id === passengerId)) throw new PlanEditError("This passenger is no longer registered.");
  if ((previous.assignments.find(a => a.passengerId === passengerId)?.driverId ?? null) === driverId) {
    throw new PlanEditError("Choose a different destination for this passenger.");
  }
  const selection: Pick<Assignment, "driverId" | "passengerId">[] = previous.assignments.filter(a => a.passengerId !== passengerId);
  if (driverId !== null) {
    const driver = input.drivers.find(d => d.id === driverId);
    if (!driver) throw new PlanEditError("This driver is no longer available.");
    if (selection.filter(a => a.driverId === driverId).length >= driver.seatCapacity) {
      throw new PlanEditError("This driver has no seats left in the plan.");
    }
    selection.push({ driverId, passengerId });
  }
  return priceAssignments(input, selection);
}

export function priceAssignments(input: MatchInput, selection: readonly Pick<Assignment, "driverId" | "passengerId">[]): MatchingResult {
  const costs = buildCostLookup(input);
  const assignments = selection.map(pair => {
    const cost = costs.get(edgeKey(pair.driverId, pair.passengerId));
    if (cost === undefined) throw new PlanEditError("A selected pickup is outside the driver's detour limit or has no available route.");
    return { ...pair, cost };
  }).sort((a, b) => asciiLess(a.passengerId, b.passengerId));
  const assigned = new Set(assignments.map(a => a.passengerId));
  const result = {
    assignments,
    unassignedPassengerIds: input.passengers.map(p => p.id).filter(id => !assigned.has(id)).sort(asciiLess),
    matchedCount: assignments.length,
    totalCost: assignments.reduce((sum, a) => sum + a.cost, 0),
  };
  assertFeasible(input, result);
  return result;
}
