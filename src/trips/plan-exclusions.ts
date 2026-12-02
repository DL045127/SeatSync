import { z } from "zod";
import { LIMITS, type PlanExclusions } from "../contracts/index.ts";
import { StoredDataError } from "../contracts/errors.ts";
import type { MatchInput } from "../matching/types.ts";

const id = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
const exclusionsSchema = z.object({
  driverIds: z.array(id).max(LIMITS.driversPerTrip),
  passengerIds: z.array(id).max(LIMITS.passengersPerTrip),
}).strict();

export const noPlanExclusions: PlanExclusions = { driverIds: [], passengerIds: [] };

export function parsePlanExclusions(value: unknown): PlanExclusions {
  // Missing JSON fields come back as SQL NULL on the saved-dashboard read.
  if (value === undefined || value === null) return noPlanExclusions;
  const parsed = exclusionsSchema.safeParse(value);
  if (!parsed.success) throw new StoredDataError("Stored plan exclusions are malformed.");
  return parsed.data;
}

export function readPlanExclusions(result: unknown): PlanExclusions {
  return parsePlanExclusions((result as { exclusions?: unknown } | null)?.exclusions);
}

export function hasPlanExclusions(exclusions: PlanExclusions): boolean {
  return exclusions.driverIds.length > 0 || exclusions.passengerIds.length > 0;
}

type RosterMember = { id: string; active?: boolean };

/** Validate stored exclusions against authoritative members and reviewed pairs. */
export function assertPlanExclusions(
  exclusions: PlanExclusions,
  roster: { drivers: readonly RosterMember[]; passengers: readonly RosterMember[] },
  assignments: readonly { driverId: string; passengerId: string }[],
): void {
  const driverIds = new Set(exclusions.driverIds);
  const passengerIds = new Set(exclusions.passengerIds);
  const activeDrivers = new Set(roster.drivers.filter(d => d.active !== false).map(d => d.id));
  const activePassengers = new Set(roster.passengers.filter(p => p.active !== false).map(p => p.id));
  if (driverIds.size !== exclusions.driverIds.length || passengerIds.size !== exclusions.passengerIds.length ||
      exclusions.driverIds.some(id => !activeDrivers.has(id)) || exclusions.passengerIds.some(id => !activePassengers.has(id))) {
    throw new StoredDataError("Stored plan exclusions disagree with the active roster.");
  }
  if (assignments.some(a => driverIds.has(a.driverId) || passengerIds.has(a.passengerId))) {
    throw new StoredDataError("Stored plan assigns an excluded participant.");
  }
}

export function filterPlanInput(input: MatchInput, exclusions: PlanExclusions): MatchInput {
  const driverIds = new Set(exclusions.driverIds);
  const passengerIds = new Set(exclusions.passengerIds);
  return {
    drivers: input.drivers.filter(d => !driverIds.has(d.id)),
    passengers: input.passengers.filter(p => !passengerIds.has(p.id)),
    edges: input.edges.filter(e => !driverIds.has(e.driverId) && !passengerIds.has(e.passengerId)),
  };
}
