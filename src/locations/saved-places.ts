import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { StoredDataError, TerminalBusinessError, TransientFailure } from "../contracts/errors.ts";
import { classifyUnkeyedFailure } from "../db/classify.ts";
import { assertDataset } from "../db/dataset.ts";
import { RequestDeadline, searchDeadline } from "../db/deadline.ts";
import { datasetLock } from "../db/local-target.ts";
import { withTransaction } from "../db/transaction.ts";
import { coordinateKey } from "../routing/matrix.ts";
import { lockWorkspaceId, readWorkspaceId } from "../workspaces/service.ts";
import { addressProvider } from "./config.ts";
import { defaultSelectionDeps, detailOf, loadMasterOr503, readGeneration, verifyAttachment, warnIfAddressTripsExistViaPool, type AttachExpectation } from "./selection-service.ts";
import { signSelection } from "./selection-token.ts";
import { parseStoredSnapshot, snapshotBodySchema, type LocationSnapshot } from "./snapshot.ts";

export interface SavedPlaceAttachment {
  tripId: string;
  workspaceId: string;
  generation: string;
  transactionId: string;
  kind: "venue" | "participant";
  location: LocationSnapshot;
}

export async function verifyPlace(client: PoolClient, token: string, scope: AttachExpectation) {
  let generation = "";
  const location = await verifyAttachment(client, token, { ...scope, onVerified: value => { generation = value; } });
  return { generation, kind: scope.purpose === "venue" ? "venue" as const : "participant" as const, location };
}

// Both sides use the stored place identity. The namespace is separate from
// keyed-request locks. A hash collision can only add serialization.
const placeCommitLock = (identity: string) =>
  `hashtextextended(jsonb_build_array('saved-place-commit-v1'::text,${identity})::text, 0)`;

export async function lockSavedPlaceAttachment(
  client: PoolClient,
  attachment: Omit<SavedPlaceAttachment, "transactionId">,
): Promise<void> {
  const { location, workspaceId, kind } = attachment;
  if (location.provider !== "fixture") return;
  await client.query(
    `SELECT pg_advisory_xact_lock_shared(${placeCommitLock("$1::uuid,$2::text,$3::text,$4::text,$5::jsonb")})`,
    [workspaceId, location.provider, kind, coordinateKey(location), JSON.stringify(snapshotBodySchema.strip().parse(location))],
  );
}

const limit = 500;

async function guarded<T>(pool: Pool, mode: "read" | "write", work: (client: PoolClient) => Promise<T>, deadline = searchDeadline(), lockTimeoutMs?: number) {
  return withTransaction(pool, mode, async client => {
    await client.query("SELECT pg_advisory_xact_lock_shared($1::int, $2::int)", [...datasetLock]);
    await assertDataset(client);
    return work(client);
  }, deadline, { lockTimeoutMs }).catch(error => { throw classifyUnkeyedFailure(error); });
}

async function ownsTrip(client: PoolClient, tripId: string, workspaceId: string): Promise<boolean> {
  const result = await client.query<{ venue_location: unknown }>(
    "SELECT venue_location FROM trips WHERE id=$1 AND workspace_id=$2 AND location_mode='address'",
    [tripId, workspaceId],
  );
  return !!result.rows[0] && parseStoredSnapshot(result.rows[0].venue_location).provider === "fixture";
}

/** Optional post-response write. A failed or replayed mutation has no attachment to schedule. */
export async function saveAttachedPlace(pool: Pool, secret: string, attachment: SavedPlaceAttachment): Promise<void> {
  if (attachment.location.provider !== "fixture") return;
  const deadline = new RequestDeadline(200, () => new TransientFailure("DATABASE_BUSY", "Saved-place write timed out."));
  try {
    await guarded(pool, "write", async client => {
      if (await readGeneration(client) !== attachment.generation) return;
      // The workspace lock serializes insertion, eviction and explicit deletion.
      const owner = await lockWorkspaceId(client, secret);
      if (owner !== attachment.workspaceId || !await ownsTrip(client, attachment.tripId, owner)) return;
      const { provider } = attachment.location;
      const snapshot = snapshotBodySchema.strip().parse(attachment.location);
      await client.query(
        `INSERT INTO saved_places(workspace_id, provider, kind, point_key, snapshot)
         SELECT $1,$2,$3,$4,$5::jsonb
         WHERE NOT EXISTS (
           SELECT 1 FROM saved_place_deletions
           WHERE workspace_id=$1
             AND place_key=sha256(convert_to(jsonb_build_array($2::text,$3::text,$4::text,$5::jsonb)::text,'UTF8'))
             AND pg_visible_in_snapshot($6::xid8, deleted_snapshot)
         )
         ON CONFLICT (workspace_id,provider,kind,point_key,snapshot)
         DO UPDATE SET last_used_at=clock_timestamp()`,
        [owner, provider, attachment.kind, coordinateKey(attachment.location), JSON.stringify(snapshot), attachment.transactionId],
      );
      await client.query(
        `DELETE FROM saved_places WHERE id IN (
           SELECT id FROM saved_places WHERE workspace_id=$1 ORDER BY last_used_at DESC,id OFFSET $2
         )`, [owner, limit],
      );
      await client.query(
        `DELETE FROM saved_places WHERE id IN (
           SELECT id FROM saved_places WHERE last_used_at < now() - interval '365 days'
           ORDER BY last_used_at,id LIMIT 1000 FOR UPDATE SKIP LOCKED
         )`,
      );
    }, deadline, 50);
  } catch {
    // The trip and its receipt already committed.
  }
}

const scopeSchema = z.discriminatedUnion("purpose", [
  z.object({ purpose: z.literal("venue"), expectedWorkspaceId: z.uuid().transform(id => id.toLowerCase()) }).strict(),
  z.object({ purpose: z.enum(["driver_start", "pickup"]), tripId: z.uuid().transform(id => id.toLowerCase()) }).strict(),
]);
type PlaceScope = z.infer<typeof scopeSchema>;

async function scopeAllowed(client: PoolClient, scope: PlaceScope, workspaceId: string) {
  if (scope.purpose !== "venue") return ownsTrip(client, scope.tripId, workspaceId);
  if (scope.expectedWorkspaceId !== workspaceId) {
    throw new TerminalBusinessError(409, "WORKSPACE_CHANGED", "Confirm the current workspace before choosing saved places.");
  }
  return true;
}

function parseSavedSnapshot(raw: unknown) {
  const parsed = snapshotBodySchema.safeParse(raw);
  if (!parsed.success) throw new StoredDataError("A stored saved place is malformed.", parsed.error);
  return parsed.data;
}

function placeView(id: string, raw: unknown) {
  const snapshot = parseSavedSnapshot(raw);
  return { id, label: snapshot.label, detail: detailOf(snapshot), address: snapshot.address,
    countryCode: snapshot.countryCode, attribution: snapshot.attribution, provider: "fixture" as const };
}

export type SavedPlaceView = ReturnType<typeof placeView>;

export async function listSavedPlaces(pool: Pool, secret: string | undefined, raw: unknown, signal?: AbortSignal) {
  const scope = scopeSchema.parse(raw);
  if (!secret || addressProvider() !== "fixture") return [];
  return guarded(pool, "read", async client => {
    const owner = await readWorkspaceId(client, secret);
    if (!owner || !await scopeAllowed(client, scope, owner)) return [];
    const result = await client.query<{ id: string; snapshot: unknown }>(
      `SELECT id,snapshot FROM saved_places WHERE workspace_id=$1 AND provider='fixture' AND kind=$2
       ORDER BY last_used_at DESC,id LIMIT $3`, [owner, scope.purpose === "venue" ? "venue" : "participant", limit],
    );
    return result.rows.map(row => placeView(row.id, row.snapshot));
  }, searchDeadline(signal));
}

const missing = () => new TerminalBusinessError(404, "NOT_FOUND", "Saved place not found.");

export async function selectSavedPlace(pool: Pool, secret: string | undefined, rawId: string, raw: unknown, signal?: AbortSignal) {
  const scope = scopeSchema.parse(raw);
  const id = z.uuid().parse(rawId);
  if (!secret || addressProvider() !== "fixture") throw missing();
  const deadline = searchDeadline(signal);
  const deps = defaultSelectionDeps();
  let createdKey = false;
  const selection = await guarded(pool, "write", async client => {
    const owner = await lockWorkspaceId(client, secret);
    if (!owner || !await scopeAllowed(client, scope, owner)) throw missing();
    const result = await client.query<{ snapshot: unknown }>(
      `UPDATE saved_places SET last_used_at=clock_timestamp()
       WHERE id=$1 AND workspace_id=$2 AND provider='fixture' AND kind=$3 RETURNING snapshot`,
      [id, owner, scope.purpose === "venue" ? "venue" : "participant"],
    );
    if (!result.rows[0]) throw missing();
    const generation = await readGeneration(client);
    const { master, created } = await deadline.wait(loadMasterOr503(deps));
    createdKey = created;
    const snapshot = parseSavedSnapshot(result.rows[0].snapshot);
    const token = signSelection({
      context: { master, generation }, id: randomUUID(), nowMs: deps.now(), provider: "fixture",
      purpose: scope.purpose, tripId: scope.purpose === "venue" ? null : scope.tripId, snapshot,
    });
    return { label: snapshot.label, token };
  }, deadline);
  // This diagnostic uses a separate, short transaction after the selection
  // commits. A locked trips table cannot poison the caller's transaction.
  if (createdKey) {
    const warningDeadline = new RequestDeadline(75, () => new TransientFailure("DATABASE_BUSY", "Selection warning timed out."));
    await warnIfAddressTripsExistViaPool(pool, deps, warningDeadline);
  }
  return selection;
}

export async function deleteSavedPlace(pool: Pool, secret: string | undefined, rawId: string, raw: unknown) {
  const scope = scopeSchema.parse(raw);
  const id = z.uuid().parse(rawId);
  if (!secret) throw missing();
  return guarded(pool, "write", async client => {
    const owner = await lockWorkspaceId(client, secret);
    if (!owner || !await scopeAllowed(client, scope, owner)) throw missing();
    const kind = scope.purpose === "venue" ? "venue" : "participant";
    // Take the exclusive lock in a separate statement, so the delete snapshot
    // includes attachment transactions that committed while we waited.
    const locked = await client.query(
      `SELECT pg_advisory_xact_lock(${placeCommitLock("workspace_id,provider,kind,point_key,snapshot")})
       FROM saved_places WHERE id=$1 AND workspace_id=$2 AND kind=$3`,
      [id, owner, kind],
    );
    if (!locked.rowCount) throw missing();
    const result = await client.query(
      `WITH removed AS (
         DELETE FROM saved_places WHERE id=$1 AND workspace_id=$2 AND kind=$3
         RETURNING workspace_id, provider, kind, point_key, snapshot
       )
       INSERT INTO saved_place_deletions(workspace_id, place_key, deleted_snapshot)
       SELECT workspace_id, sha256(convert_to(jsonb_build_array(provider,kind,point_key,snapshot)::text,'UTF8')),
         pg_current_snapshot() FROM removed
       ON CONFLICT (workspace_id, place_key) DO UPDATE SET deleted_snapshot=EXCLUDED.deleted_snapshot`,
      [id, owner, kind],
    );
    if (!result.rowCount) throw missing();
  });
}
