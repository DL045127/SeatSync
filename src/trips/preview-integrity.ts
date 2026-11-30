// Checks on a STORED preview before it is served again (ISSUE-066). A stored hit
// is returned without recomputation, so nothing else stands between a corrupt or
// hand-edited row and the browser. These checks use only the roster at the
// preview's version (no private leg evidence) and apply to zone and address
// trips alike.

import { StoredDataError } from "../contracts/errors.ts";
import { z } from "zod";
import { edgeKey, type Assignment, type MatchingResult, type SharedPickupResult, type StopCharge } from "../matching/types.ts";

export type PreviewPlan = MatchingResult | SharedPickupResult;

export interface RosterFacts {
  drivers: ReadonlyArray<{ id: string; seats: number; active: boolean }>;
  passengers: ReadonlyArray<{ id: string; active: boolean }>;
}

/**
 * The result must describe THIS trip's roster: every assigned driver is an
 * active driver with room, every passenger active and assigned once, nobody from
 * outside the trip appears, and the assigned and unassigned passengers together
 * are exactly the active passengers. A foreign UUID, an over-full driver, a
 * canceled driver or a withdrawn passenger is a server-side failure.
 */
export function assertResultMatchesRoster(result: PreviewPlan, roster: RosterFacts, which: string): void {
  const fail = (reason: string): never => {
    throw new StoredDataError(`Stored ${which} result ${reason}.`);
  };
  const active = new Set(roster.passengers.filter((p) => p.active).map((p) => p.id));
  const seats = new Map(roster.drivers.filter((d) => d.active).map((d) => [d.id, d.seats] as const));
  const used = new Map<string, number>();
  const seen = new Set<string>();
  for (const a of result.assignments) {
    if (!active.has(a.passengerId)) fail("names a passenger outside this trip's active roster");
    if (!seats.has(a.driverId)) fail("names a driver outside this trip's active roster");
    if (seen.has(a.passengerId)) fail("assigns a passenger twice");
    seen.add(a.passengerId);
    const count = (used.get(a.driverId) ?? 0) + 1;
    used.set(a.driverId, count);
    if (count > (seats.get(a.driverId) ?? 0)) fail("assigns a driver beyond its seats");
  }
  for (const id of result.unassignedPassengerIds) {
    if (!active.has(id)) fail("lists an unassigned passenger outside this trip's active roster");
    if (seen.has(id)) fail("lists a passenger as both assigned and unassigned");
    seen.add(id);
  }
  if (seen.size !== active.size) fail("does not cover exactly the active passengers");
  if ("charges" in result && result.charges.some(charge => !active.has(charge.stopId))) {
    fail("names a stop outside this trip's active roster");
  }
}

/** Copy ONLY the contract's fields, so a stored extra field can never reach a response. */
function pickResult(result: MatchingResult): MatchingResult {
  return {
    assignments: result.assignments.map((a) => ({ passengerId: a.passengerId, driverId: a.driverId, cost: a.cost })),
    unassignedPassengerIds: [...result.unassignedPassengerIds],
    matchedCount: result.matchedCount,
    totalCost: result.totalCost,
  };
}

/**
 * Validate a stored/computed result shape, including each nested element,
 * before serving it (ISSUE-025). A cached row with, e.g., `assignments: [null]`
 * is corrupt and must not be served as 200.
 */
function nonNegInt(n: unknown): n is number {
  return typeof n === "number" && Number.isInteger(n) && n >= 0;
}

/**
 * Participant IDs in a stored result must be canonical lowercase UUIDs, the
 * same form the matching domain requires on input. Checking the canonical form
 * (not just "a string") before the uniqueness scan makes that scan correct:
 * two spellings of one UUID (e.g. upper- vs lowercase) can no longer slip
 * through `seen` as distinct passengers (ISSUE-025).
 */
const CANONICAL_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function canonicalUuid(id: unknown): id is string {
  return typeof id === "string" && CANONICAL_UUID_RE.test(id);
}

/**
 * A valid assignment: canonical-UUID IDs and a cost that is an INTEGER within
 * the matching contract's [0, 10000] range. Fractional (0.5) or negative (-1)
 * costs are invalid even when a pair happens to sum to a plausible total
 * (ISSUE-025).
 */
function validAssignment(a: unknown): boolean {
  if (!a || typeof a !== "object") return false;
  const x = a as { passengerId?: unknown; driverId?: unknown; cost?: unknown };
  return (
    canonicalUuid(x.passengerId) &&
    canonicalUuid(x.driverId) &&
    typeof x.cost === "number" &&
    Number.isInteger(x.cost) &&
    x.cost >= 0 &&
    x.cost <= 10_000
  );
}

function validResult(value: unknown, shared: boolean): value is MatchingResult {
  const r = value as MatchingResult;
  if (
    !r || typeof r !== "object" ||
    !Array.isArray(r.assignments) ||
    !r.assignments.every(validAssignment) ||
    !Array.isArray(r.unassignedPassengerIds) ||
    !r.unassignedPassengerIds.every(canonicalUuid) ||
    !nonNegInt(r.matchedCount) ||
    !nonNegInt(r.totalCost)
  ) {
    return false;
  }
  // Each passenger appears at most once across assignments AND the unassigned
  // list, and never in both (ISSUE-025: a passenger assigned twice is corrupt).
  const seen = new Set<string>();
  for (const a of r.assignments) {
    if (seen.has(a.passengerId)) return false;
    seen.add(a.passengerId);
  }
  for (const id of r.unassignedPassengerIds) {
    if (seen.has(id)) return false;
    seen.add(id);
  }
  // Shared plans validate their total against stop charges after decoding.
  if (r.matchedCount !== r.assignments.length) return false;
  if (shared) return true;
  const summed = r.assignments.reduce((s, a) => s + a.cost, 0);
  return r.totalCost === summed;
}

const chargeSchema = z.array(z.object({
  driverId: z.string().regex(CANONICAL_UUID_RE),
  stopId: z.string().regex(CANONICAL_UUID_RE),
  cost: z.number().int().min(0).max(10_000),
  passengerIds: z.array(z.string().regex(CANONICAL_UUID_RE)).min(1).max(8),
})).max(50);

export function assertChargeStops(charges: readonly StopCharge[], stopOf: ReadonlyMap<string, string>): void {
  if (charges.some(charge => charge.passengerIds.some(id => stopOf.get(id) !== charge.stopId))) {
    throw new StoredDataError("Stored pickup charges disagree with the roster's stops.");
  }
}

/** Validate charged pairs and their seat membership without reading any routing evidence. */
export function readStopCharges(raw: unknown, assignments: readonly Assignment[], totalCost?: number) {
  const parsed = chargeSchema.safeParse(raw);
  if (!parsed.success) throw new StoredDataError("Stored pickup charges are malformed.");
  const pairs = new Set<string>();
  const remaining = new Map(assignments.map(assignment => [assignment.passengerId, assignment]));
  if (remaining.size !== assignments.length) throw new StoredDataError("Stored pickup charges cover a duplicated assignment.");
  let total = 0;
  for (const charge of parsed.data) {
    const pair = edgeKey(charge.driverId, charge.stopId);
    if (pairs.has(pair)) throw new StoredDataError("A driver has duplicate charges for one stop.");
    pairs.add(pair);
    total += charge.cost;
    for (const id of charge.passengerIds) {
      const assignment = remaining.get(id);
      if (!assignment || assignment.driverId !== charge.driverId || assignment.cost !== charge.cost) {
        throw new StoredDataError("A pickup charge disagrees with its assignments.");
      }
      remaining.delete(id);
    }
  }
  if (remaining.size || (totalCost !== undefined && total !== totalCost)) {
    throw new StoredDataError("Stored pickup charges disagree with the plan total or coverage.");
  }
  return parsed.data;
}

export function readPreviewResult(value: unknown, shared: boolean): PreviewPlan {
  if (!validResult(value, shared)) throw new StoredDataError("Stored preview result is malformed.");
  const result = pickResult(value);
  if (!shared) return result;
  const { pricing, charges } = value as Partial<SharedPickupResult>;
  if (pricing !== "shared-stop-v1") throw new StoredDataError("Stored preview has the wrong pickup pricing version.");
  return { ...result, pricing, charges: readStopCharges(charges, result.assignments, result.totalCost) };
}
