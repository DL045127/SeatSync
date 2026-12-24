// SQL repositories. Every function receives a transaction client (the trip
// service owns all writes). Statements are parameterized. These do not decide
// business policy; the service does.

import type { PoolClient } from "pg";
import type { AddressPoint } from "../matching/address.ts";

// Test-only barrier fired inside commitPlan AFTER the assignment DELETE and
// BEFORE the INSERT loop (C-05). The W4 suite throws a terminal failure here to
// prove the savepoint rollback restores the deleted plan rather than leaving
// the trip with no assignments. Production never sets it.
let commitPlanMidHook: (() => Promise<void>) | undefined;
export function __setCommitPlanMidHook(hook: (() => Promise<void>) | undefined): void {
  commitPlanMidHook = hook;
}

export type LocationMode = "zone" | "address";

export interface TripRow {
  organizer_id: string | null;
  id: string;
  invite_id: string;
  name: string;
  destination_label: string;
  depart_at: string;
  expires_at: Date | null;
  details_version: number;
  status: "open" | "assigned" | "needs_rematch";
  version: number;
  plan_version: number | null;
  committed_preview_id: string | null;
  algorithm_version: string | null;
  committed_at: string | null;
  location_mode: LocationMode;
  /** The venue snapshot of an address trip; null for a zone trip. */
  venue_location: unknown;
}

export interface DriverRow {
  id: string;
  trip_id: string;
  zone_id: string | null;
  name: string;
  seat_capacity: number;
  active: boolean;
  location_mode: LocationMode;
  location: unknown;
  location_history_since: number;
  max_detour_minutes: number | null;
}

export interface RequestRow {
  id: string;
  trip_id: string;
  zone_id: string | null;
  name: string;
  active: boolean;
  location_mode: LocationMode;
  location: unknown;
  location_history_since: number;
}

const TRIP_COLUMNS = `organizer_id, id, invite_id, name, destination_label, depart_at, expires_at, details_version, status, version,
            plan_version, committed_preview_id, algorithm_version, committed_at,
            location_mode, venue_location`;
const DRIVER_COLUMNS = `id, trip_id, zone_id, name, seat_capacity, active,
            location_mode, location, max_detour_minutes, location_history_since`;
const REQUEST_COLUMNS = "id, trip_id, zone_id, name, active, location_mode, location, location_history_since";

/** Lock the trip row FOR UPDATE; returns undefined when the trip does not exist. */
export async function lockTrip(
  client: PoolClient,
  tripId: string,
  byInvite = false,
  includeExpired = false,
): Promise<TripRow | undefined> {
  const result = await client.query<TripRow>(
    `WITH locked AS MATERIALIZED (
       SELECT ${TRIP_COLUMNS} FROM trips WHERE ${byInvite ? "invite_id" : "id"} = $1 FOR UPDATE
     ) SELECT * FROM locked WHERE $2 OR expires_at IS NULL OR expires_at > clock_timestamp()`,
    [tripId, includeExpired],
  );
  return result.rows[0];
}

/** Read a trip without locking (for consistent read snapshots). */
export async function readTrip(
  client: PoolClient,
  tripId: string,
  byInvite = false,
): Promise<TripRow | undefined> {
  const result = await client.query<TripRow>(
    `SELECT ${TRIP_COLUMNS} FROM trips WHERE ${byInvite ? "invite_id" : "id"} = $1
     AND (expires_at IS NULL OR expires_at > statement_timestamp())`,
    [tripId],
  );
  return result.rows[0];
}

export async function insertTrip(
  client: PoolClient,
  trip: {
    name: string;
    destinationLabel: string;
    departAt: string;
    /** Set for an address trip: the immutable venue snapshot. */
    venueLocation?: unknown;
    organizerId: string;
  },
): Promise<TripRow> {
  const address = trip.venueLocation !== undefined;
  const result = await client.query<TripRow>(
    `INSERT INTO trips (name, destination_label, depart_at, location_mode, venue_location, expires_at, organizer_id)
     VALUES ($1, $2, $3, $4, $5::jsonb, GREATEST($3::timestamptz, statement_timestamp()) + interval '24 hours', $6)
     RETURNING ${TRIP_COLUMNS}`,
    [
      trip.name,
      trip.destinationLabel,
      trip.departAt,
      address ? "address" : "zone",
      address ? JSON.stringify(trip.venueLocation) : null,
      trip.organizerId,
    ],
  );
  return result.rows[0];
}

export async function expireTrip(client: PoolClient, tripId: string): Promise<void> {
  // Round down to the column precision so even an immediate read sees expiry.
  await client.query("UPDATE trips SET expires_at = date_trunc('milliseconds', clock_timestamp()) WHERE id = $1", [tripId]);
}

export async function extendTripExpiry(client: PoolClient, tripId: string): Promise<boolean> {
  const result = await client.query(
    `UPDATE trips SET expires_at = expires_at + interval '24 hours'
     WHERE id = $1 AND expires_at > clock_timestamp()`, [tripId],
  );
  return result.rowCount === 1;
}

export async function updateTripDetails(client: PoolClient, tripId: string, name: string, departAt: string): Promise<void> {
  await client.query(
    `UPDATE trips SET name = $2, depart_at = $3,
       expires_at = CASE WHEN expires_at IS NOT NULL AND $3::timestamptz > depart_at
         THEN GREATEST(expires_at, $3::timestamptz + interval '24 hours') ELSE expires_at END,
       details_version = details_version + 1
     WHERE id = $1`, [tripId, name, departAt],
  );
}

export async function countDrivers(client: PoolClient, tripId: string): Promise<number> {
  const result = await client.query<{ count: string }>(
    "SELECT count(*)::text AS count FROM drivers WHERE trip_id = $1",
    [tripId],
  );
  return Number(result.rows[0].count);
}

export async function countRequests(client: PoolClient, tripId: string): Promise<number> {
  const result = await client.query<{ count: string }>(
    "SELECT count(*)::text AS count FROM ride_requests WHERE trip_id = $1",
    [tripId],
  );
  return Number(result.rows[0].count);
}

/** Insert a driver in the trip's mode: a zone ID, or an address snapshot with its detour limit. */
export async function insertDriver(
  client: PoolClient,
  driver:
    (
    | { tripId: string; zoneId: string; name: string; seatCapacity: number }
    | { tripId: string; location: unknown; maxDetourMinutes: number; name: string; seatCapacity: number; version: number }) & { guestLeaveHash?: string },
): Promise<DriverRow> {
  const address = "location" in driver;
  const result = await client.query<DriverRow>(
    `INSERT INTO drivers (trip_id, zone_id, name, seat_capacity, location_mode, location, max_detour_minutes, guest_leave_hash, location_history_since)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9)
     RETURNING ${DRIVER_COLUMNS}`,
    [
      driver.tripId,
      address ? null : driver.zoneId,
      driver.name,
      driver.seatCapacity,
      address ? "address" : "zone",
      address ? JSON.stringify(driver.location) : null,
      address ? driver.maxDetourMinutes : null,
      driver.guestLeaveHash,
      address ? driver.version : 0,
    ],
  );
  return result.rows[0];
}

export async function insertRequest(
  client: PoolClient,
  request:
    (
    | { tripId: string; zoneId: string; name: string }
    | { tripId: string; location: unknown; name: string; version: number }) & { guestLeaveHash?: string },
): Promise<RequestRow> {
  const address = "location" in request;
  const result = await client.query<RequestRow>(
    `INSERT INTO ride_requests (trip_id, zone_id, name, location_mode, location, guest_leave_hash, location_history_since)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)
     RETURNING ${REQUEST_COLUMNS}`,
    [
      request.tripId,
      address ? null : request.zoneId,
      request.name,
      address ? "address" : "zone",
      address ? JSON.stringify(request.location) : null,
      request.guestLeaveHash,
      address ? request.version : 0,
    ],
  );
  return result.rows[0];
}

export async function findDriver(
  client: PoolClient,
  tripId: string,
  driverId: string,
): Promise<DriverRow | undefined> {
  const result = await client.query<DriverRow>(
    `SELECT ${DRIVER_COLUMNS} FROM drivers WHERE trip_id = $1 AND id = $2`,
    [tripId, driverId],
  );
  return result.rows[0];
}

export async function findRequest(
  client: PoolClient,
  tripId: string,
  requestId: string,
): Promise<RequestRow | undefined> {
  const result = await client.query<RequestRow>(
    `SELECT ${REQUEST_COLUMNS} FROM ride_requests WHERE trip_id = $1 AND id = $2`,
    [tripId, requestId],
  );
  return result.rows[0];
}

export async function updateDriverCapacity(
  client: PoolClient,
  tripId: string,
  driverId: string,
  seatCapacity: number,
): Promise<void> {
  await client.query(
    "UPDATE drivers SET seat_capacity = $3 WHERE trip_id = $1 AND id = $2",
    [tripId, driverId, seatCapacity],
  );
}

type ParticipantDetailsUpdate = { name: string; zoneId?: string; location?: unknown };

export async function updateDriverDetails(
  client: PoolClient,
  tripId: string,
  driverId: string,
  update: ParticipantDetailsUpdate & { seatCapacity: number; maxDetourMinutes?: number },
): Promise<boolean> {
  const result = await client.query(
    `UPDATE drivers
        SET name = $3, zone_id = COALESCE($4, zone_id), location = COALESCE($5::jsonb, location),
            seat_capacity = $6, max_detour_minutes = COALESCE($7, max_detour_minutes)
      WHERE trip_id = $1 AND id = $2
        AND (name, zone_id, location, seat_capacity, max_detour_minutes) IS DISTINCT FROM
            ($3, COALESCE($4, zone_id), COALESCE($5::jsonb, location), $6, COALESCE($7, max_detour_minutes))`,
    [tripId, driverId, update.name, update.zoneId, JSON.stringify(update.location), update.seatCapacity, update.maxDetourMinutes],
  );
  return result.rowCount === 1;
}

export async function updateRequestDetails(
  client: PoolClient,
  tripId: string,
  requestId: string,
  update: ParticipantDetailsUpdate,
): Promise<boolean> {
  const result = await client.query(
    `UPDATE ride_requests
        SET name = $3, zone_id = COALESCE($4, zone_id), location = COALESCE($5::jsonb, location)
      WHERE trip_id = $1 AND id = $2
        AND (name, zone_id, location) IS DISTINCT FROM
            ($3, COALESCE($4, zone_id), COALESCE($5::jsonb, location))`,
    [tripId, requestId, update.name, update.zoneId, JSON.stringify(update.location)],
  );
  return result.rowCount === 1;
}

export async function rememberReplacedLocation(
  client: PoolClient, tripId: string, kind: "driver" | "passenger",
  participantId: string, { id, providerRef, lon, lat }: AddressPoint, version: number,
): Promise<void> {
  await client.query(
    `INSERT INTO participant_location_history
       (trip_id, participant_kind, participant_id, location_id, location, replaced_at_version)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
    [tripId, kind, participantId, id, JSON.stringify({ id, providerRef, lon, lat }), version],
  );
}

export async function listReplacedLocations(client: PoolClient, tripId: string, afterVersion: number) {
  const result = await client.query<{ participant_kind: "driver" | "passenger"; participant_id: string; location: AddressPoint }>(
    `SELECT participant_kind, participant_id, location FROM participant_location_history
     WHERE trip_id = $1 AND replaced_at_version > $2
     ORDER BY replaced_at_version`, [tripId, afterVersion],
  );
  return result.rows;
}

export async function findGuestRegistration(
  client: PoolClient, tripId: string, role: "driver" | "passenger", tokenHash: string,
): Promise<{ id: string; active: boolean } | undefined> {
  const table = role === "driver" ? "drivers" : "ride_requests";
  const result = await client.query<{ id: string; active: boolean }>(
    `SELECT id, active FROM ${table} WHERE trip_id = $1 AND guest_leave_hash = $2`,
    [tripId, tokenHash],
  );
  return result.rows[0];
}

export async function countGuestAssignments(
  client: PoolClient, tripId: string, role: "driver" | "passenger", guestId: string,
): Promise<number> {
  const column = role === "driver" ? "driver_id" : "request_id";
  const result = await client.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM assignments WHERE trip_id = $1 AND ${column} = $2`,
    [tripId, guestId],
  );
  return result.rows[0].count;
}

export async function cancelDriver(
  client: PoolClient,
  tripId: string,
  driverId: string,
): Promise<void> {
  await client.query(
    "UPDATE drivers SET active = false WHERE trip_id = $1 AND id = $2",
    [tripId, driverId],
  );
}

export async function withdrawRequestRow(
  client: PoolClient,
  tripId: string,
  requestId: string,
): Promise<void> {
  await client.query(
    "UPDATE ride_requests SET active = false WHERE trip_id = $1 AND id = $2",
    [tripId, requestId],
  );
}

/** Bump the trip version by one while open. Keeps status unchanged. */
export async function bumpVersionOpen(
  client: PoolClient,
  tripId: string,
): Promise<number> {
  const result = await client.query<{ version: number }>(
    "UPDATE trips SET version = version + 1 WHERE id = $1 RETURNING version",
    [tripId],
  );
  return result.rows[0].version;
}

/**
 * Apply whole-plan invalidation after a roster change or an explicit clear:
 * delete all assignments, clear plan metadata, bump version,
 * and set needs_rematch. Returns the new version.
 */
export async function invalidatePlanAndBump(
  client: PoolClient,
  tripId: string,
): Promise<number> {
  await client.query("DELETE FROM assignments WHERE trip_id = $1", [tripId]);
  const result = await client.query<{ version: number }>(
    `UPDATE trips
       SET version = version + 1,
           status = 'needs_rematch',
           plan_version = NULL,
           committed_preview_id = NULL,
           algorithm_version = NULL,
           committed_at = NULL
     WHERE id = $1
     RETURNING version`,
    [tripId],
  );
  return result.rows[0].version;
}

export async function listDrivers(
  client: PoolClient,
  tripId: string,
): Promise<DriverRow[]> {
  const result = await client.query<DriverRow>(
    `SELECT ${DRIVER_COLUMNS} FROM drivers WHERE trip_id = $1 ORDER BY created_at, id`,
    [tripId],
  );
  return result.rows;
}

export async function listRequests(
  client: PoolClient,
  tripId: string,
): Promise<RequestRow[]> {
  const result = await client.query<RequestRow>(
    `SELECT ${REQUEST_COLUMNS} FROM ride_requests WHERE trip_id = $1 ORDER BY created_at, id`,
    [tripId],
  );
  return result.rows;
}

export interface AssignmentRow {
  trip_id: string;
  request_id: string;
  driver_id: string;
  pickup_cost: number;
  committed_version: number;
}

export async function listAssignments(
  client: PoolClient,
  tripId: string,
): Promise<AssignmentRow[]> {
  const result = await client.query<AssignmentRow>(
    `SELECT trip_id, request_id, driver_id, pickup_cost, committed_version
       FROM assignments WHERE trip_id = $1 ORDER BY request_id`,
    [tripId],
  );
  return result.rows;
}

export interface ZoneCostRow {
  driver_zone_id: string;
  passenger_zone_id: string;
  cost: number;
}

export async function listZoneCosts(client: PoolClient): Promise<ZoneCostRow[]> {
  const result = await client.query<ZoneCostRow>(
    "SELECT driver_zone_id, passenger_zone_id, cost FROM zone_costs",
  );
  return result.rows;
}

export interface PreviewRow {
  id: string;
  trip_id: string;
  base_version: number;
  algorithm_version: string;
  optimal_result: unknown;
  greedy_result: unknown;
  cost_unit: "zone_cost" | "detour_seconds";
  routing_policy: string | null;
  /** Public estimate summary (address previews). The private evidence is never in this row. */
  summary: unknown;
}

// Display reads and stored hits select exactly these columns. The private leg
// evidence column is deliberately absent; only commit loads it, through
// findPreviewEvidence.
const PREVIEW_COLUMNS =
  "id, trip_id, base_version, algorithm_version, optimal_result, greedy_result, cost_unit, routing_policy, summary";
// Existing edited rows have non-empty keys. Reopened drafts carry an explicit
// flag so an unedited copy can be distinguished from a manual assignment.
const PREVIEW_EDITED = "COALESCE(optimal_result->'manuallyEdited' = 'true'::jsonb, selection_key <> '') AS manually_edited";

/** Find an immutable preview. The empty selection key identifies the automatic plan. */
export async function findPreviewByKey(
  client: PoolClient,
  tripId: string,
  baseVersion: number,
  algorithmVersion: string,
  selectionKey = "",
): Promise<PreviewRow | undefined> {
  const result = await client.query<PreviewRow>(
    `SELECT ${PREVIEW_COLUMNS}
       FROM match_previews
      WHERE trip_id = $1 AND base_version = $2 AND algorithm_version = $3 AND selection_key = $4`,
    [tripId, baseVersion, algorithmVersion, selectionKey],
  );
  return result.rows[0];
}

/** Find a preview by its id within a trip. */
export async function findPreviewById(
  client: PoolClient,
  tripId: string,
  previewId: string,
): Promise<(PreviewRow & { manually_edited: boolean }) | undefined> {
  const result = await client.query<PreviewRow & { manually_edited: boolean }>(
    `SELECT ${PREVIEW_COLUMNS}, ${PREVIEW_EDITED} FROM match_previews WHERE trip_id = $1 AND id = $2`,
    [tripId, previewId],
  );
  return result.rows[0];
}

/**
 * The NEWEST earlier automatic preview of this trip under this routing policy, which is the
 * one candidate offered for reuse: the highest base version at or below
 * `maxVersion` (ties prefer the current algorithm, then preview ID). Its schema is deliberately NOT part of the
 * query. If the newest row cannot be read, the caller discards the whole
 * candidate rather than silently reaching for an older row, so a missing or
 * wiped schema must still be returned here to be noticed. This loads the private
 * evidence column for leg reuse.
 */
export async function findReuseCandidate(
  client: PoolClient,
  tripId: string,
  routingPolicy: string,
  maxVersion: number,
  preferredAlgorithms: readonly string[],
): Promise<{ id: string; baseVersion: number; algorithmVersion: string; evidence: unknown } | undefined> {
  const result = await client.query<{ id: string; base_version: number; algorithm_version: string; evidence: unknown }>(
    `SELECT id, base_version, algorithm_version, evidence
       FROM match_previews
      WHERE trip_id = $1 AND routing_policy = $2 AND cost_unit = 'detour_seconds'
        AND base_version <= $3 AND selection_key = ''
      ORDER BY base_version DESC, array_position($4::text[], algorithm_version) NULLS LAST, id DESC
      LIMIT 1`,
    [tripId, routingPolicy, maxVersion, preferredAlgorithms],
  );
  const row = result.rows[0];
  return row && { id: row.id, baseVersion: row.base_version, algorithmVersion: row.algorithm_version, evidence: row.evidence };
}

/**
 * The public estimate summary of a preview, with the routing policy recorded in
 * the row's own column so the summary can be checked against it. Never selects
 * the private evidence column.
 */
export async function findPreviewSummary(
  client: PoolClient,
  tripId: string,
  previewId: string,
  includeCharges: boolean,
): Promise<{ summary: unknown; algorithmVersion: string; routingPolicy: string | null; charges?: unknown; manuallyEdited: boolean; exclusions: unknown } | undefined> {
  const result = await client.query<{ summary: unknown; algorithm_version: string; routing_policy: string | null; charges?: unknown; manually_edited: boolean; exclusions: unknown }>(
    `SELECT summary, algorithm_version, routing_policy, ${PREVIEW_EDITED}, optimal_result->'exclusions' AS exclusions${includeCharges ? ", optimal_result->'charges' AS charges" : ""}
     FROM match_previews WHERE trip_id = $1 AND id = $2`,
    [tripId, previewId],
  );
  const row = result.rows[0];
  return row && { summary: row.summary, algorithmVersion: row.algorithm_version, routingPolicy: row.routing_policy,
    charges: row.charges, manuallyEdited: row.manually_edited, exclusions: row.exclusions };
}

/**
 * What a stored result is checked against before it is served again: the id,
 * seat count and activity of every driver and the id and activity of every
 * passenger. Include only active pickup coordinates when validating shared stops.
 */
export async function listParticipantFacts(
  client: PoolClient,
  tripId: string,
  includePickupCoordinates: boolean,
): Promise<{
  drivers: Array<{ id: string; seats: number; active: boolean }>;
  passengers: Array<{ id: string; active: boolean; coordinates?: unknown }>;
}> {
  const drivers = await client.query<{ id: string; seat_capacity: number; active: boolean }>(
    "SELECT id, seat_capacity, active FROM drivers WHERE trip_id = $1", [tripId]);
  const passengers = await client.query<{ id: string; active: boolean; coordinates?: unknown }>(
    `SELECT id, active${includePickupCoordinates
      ? ", CASE WHEN active THEN jsonb_build_array(location->'lon', location->'lat') END AS coordinates"
      : ""} FROM ride_requests WHERE trip_id = $1`, [tripId]);
  return {
    drivers: drivers.rows.map((d) => ({ id: d.id, seats: d.seat_capacity, active: d.active })),
    passengers: passengers.rows,
  };
}

/** Read only the attribution labels for the active address roster. */
export async function listParticipantAttributions(client: PoolClient, tripId: string): Promise<string[]> {
  const { rows } = await client.query<{ attribution: string }>(
    `SELECT location->>'attribution' AS attribution FROM drivers WHERE trip_id = $1 AND active
     UNION
     SELECT location->>'attribution' AS attribution FROM ride_requests WHERE trip_id = $1 AND active
     ORDER BY attribution`, [tripId],
  );
  return rows.map(row => row.attribution);
}

/** Load the private routing evidence used to validate or edit a preview. */
export async function findPreviewEvidence(
  client: PoolClient,
  tripId: string,
  previewId: string,
): Promise<unknown> {
  const result = await client.query<{ evidence: unknown }>(
    "SELECT evidence FROM match_previews WHERE trip_id = $1 AND id = $2",
    [tripId, previewId],
  );
  return result.rows[0]?.evidence;
}

export async function insertPreview(
  client: PoolClient,
  preview: {
    tripId: string;
    baseVersion: number;
    algorithmVersion: string;
    selectionKey?: string;
    optimalResult: unknown;
    greedyResult: unknown;
    /** Present for an address preview: its policy, public summary and private evidence. */
    address?: { routingPolicy: string; summary: unknown; evidence: unknown };
  },
): Promise<PreviewRow> {
  const address = preview.address;
  const result = await client.query<PreviewRow>(
    `INSERT INTO match_previews
       (trip_id, base_version, algorithm_version, optimal_result, greedy_result,
        cost_unit, routing_policy, summary, evidence, selection_key)
     VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6, $7, $8::jsonb, $9::jsonb, $10)
     RETURNING ${PREVIEW_COLUMNS}`,
    [
      preview.tripId,
      preview.baseVersion,
      preview.algorithmVersion,
      JSON.stringify(preview.optimalResult),
      JSON.stringify(preview.greedyResult),
      address ? "detour_seconds" : "zone_cost",
      address ? address.routingPolicy : null,
      address ? JSON.stringify(address.summary) : null,
      address ? JSON.stringify(address.evidence) : null,
      preview.selectionKey ?? "",
    ],
  );
  return result.rows[0];
}

/**
 * Atomically replace the committed plan: delete existing assignments, insert the
 * new ones at `committedVersion`, then set the trip to `assigned` with plan
 * metadata and the incremented version.
 */
export async function commitPlan(
  client: PoolClient,
  params: {
    tripId: string;
    previewId: string;
    algorithmVersion: string;
    committedVersion: number;
    assignments: Array<{ requestId: string; driverId: string; pickupCost: number }>;
  },
): Promise<void> {
  await client.query("DELETE FROM assignments WHERE trip_id = $1", [params.tripId]);
  if (commitPlanMidHook) await commitPlanMidHook();
  for (const a of params.assignments) {
    await client.query(
      `INSERT INTO assignments (trip_id, request_id, driver_id, pickup_cost, committed_version)
       VALUES ($1, $2, $3, $4, $5)`,
      [params.tripId, a.requestId, a.driverId, a.pickupCost, params.committedVersion],
    );
  }
  await client.query(
    `UPDATE trips
        SET version = $2,
            status = 'assigned',
            plan_version = $2,
            committed_preview_id = $3,
            algorithm_version = $4,
            committed_at = now()
      WHERE id = $1`,
    [params.tripId, params.committedVersion, params.previewId, params.algorithmVersion],
  );
}
