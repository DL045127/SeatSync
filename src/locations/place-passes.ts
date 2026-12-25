import { createHash, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { StoredDataError, TerminalBusinessError, TransientFailure } from "../contracts/errors.ts";
import { normalizeUuid } from "../contracts/index.ts";
import { classifyUnkeyedFailure } from "../db/classify.ts";
import { isTransportError } from "../db/commit-outcome.ts";
import { assertDataset } from "../db/dataset.ts";
import { RequestDeadline, searchDeadline } from "../db/deadline.ts";
import { datasetLock } from "../db/local-target.ts";
import { withTransaction } from "../db/transaction.ts";
import { readTrip } from "../trips/repository.ts";
import { defaultSelectionDeps, loadMasterOr503, readGeneration, warnIfAddressTripsExistViaPool } from "./selection-service.ts";
import { signSelection } from "./selection-token.ts";
import { parseStoredSnapshot, snapshotBodySchema, type LocationSnapshot } from "./snapshot.ts";

const passHex = z.string().regex(/^[a-f0-9]{64}$/);
const commandSchema = z.object({ action: z.enum(["use", "forget"]), secret: passHex }).strict();

function unavailable() {
  return new TerminalBusinessError(404, "NOT_FOUND", "Remembered address is unavailable.");
}

/** Keep the optional write inside the registration transaction and its receipt. */
export async function saveGuestPass(client: PoolClient, hash: string, location: LocationSnapshot): Promise<number | null> {
  const snapshot = snapshotBodySchema.strip().parse(location);
  await client.query("SAVEPOINT guest_place_pass");
  try {
    const { rows: [settings] } = await client.query<{ lock: string; statement: string }>(
      "SELECT current_setting('lock_timeout') AS lock, current_setting('statement_timeout') AS statement",
    );
    await client.query("SELECT set_config('lock_timeout','50ms',true), set_config('statement_timeout','100ms',true)");
    const { rows: [saved] } = await client.query<{ expires_at: Date }>(
      `INSERT INTO place_passes(pass_hash,provider,snapshot,last_used_at)
       VALUES ($1,$2,$3::jsonb,statement_timestamp()) ON CONFLICT (pass_hash) DO NOTHING
       RETURNING last_used_at + interval '180 days' AS expires_at`,
      [hash, location.provider, JSON.stringify(snapshot)],
    );
    await client.query("SELECT set_config('lock_timeout',$1,true), set_config('statement_timeout',$2,true)",
      [settings.lock, settings.statement]);
    await client.query("RELEASE SAVEPOINT guest_place_pass");
    return saved?.expires_at.getTime() ?? null;
  } catch (error) {
    if (isTransportError(error)) throw error;
    await client.query("ROLLBACK TO SAVEPOINT guest_place_pass");
    await client.query("RELEASE SAVEPOINT guest_place_pass");
    return null;
  }
}

export async function manageGuestPass(pool: Pool, rawInviteId: string, raw: unknown, deadline = searchDeadline()) {
  const inviteId = normalizeUuid(rawInviteId);
  const command = commandSchema.safeParse(raw);
  // Generic errors avoid echoing secret input in validation details.
  if (!command.success) throw unavailable();
  const { action, secret } = command.data;
  const hash = createHash("sha256").update(secret, "utf8").digest("hex");
  const deps = defaultSelectionDeps();
  let createdKey = false;
  const body = await withTransaction(pool, "write", async client => {
    await client.query("SELECT pg_advisory_xact_lock_shared($1::int,$2::int)", [...datasetLock]);
    await assertDataset(client);
    if (action === "forget") {
      await client.query("DELETE FROM place_passes WHERE pass_hash=$1", [hash]);
      return { forgotten: true };
    }

    const trip = await readTrip(client, inviteId, true);
    const provider = deps.provider();
    if (!trip || trip.location_mode !== "address") throw unavailable();
    if (provider === "off" || parseStoredSnapshot(trip.venue_location).provider !== provider) {
      throw new TransientFailure("ADDRESS_PROVIDER_UNAVAILABLE", "This trip’s address provider is unavailable.");
    }
    const { rows: [row] } = await client.query<{ snapshot: unknown; expires_at: Date }>(
      `UPDATE place_passes SET last_used_at=GREATEST(last_used_at, clock_timestamp())
       WHERE pass_hash=$1 AND provider=$2
         AND last_used_at > clock_timestamp() - interval '180 days'
       RETURNING snapshot, last_used_at + interval '180 days' AS expires_at`, [hash, provider],
    );
    if (!row) {
      const { rowCount } = await client.query(
        `SELECT 1 FROM place_passes WHERE pass_hash=$1 AND provider<>$2
         AND last_used_at > clock_timestamp() - interval '180 days'`, [hash, provider],
      );
      if (rowCount) throw new TerminalBusinessError(409, "GUEST_PASS_PROVIDER_MISMATCH",
        "This remembered pickup uses a different address provider.");
      throw unavailable();
    }
    const snapshot = snapshotBodySchema.safeParse(row.snapshot);
    if (!snapshot.success) throw new StoredDataError("A remembered address is malformed.");
    const generation = await readGeneration(client);
    const { master, created } = await deadline.wait(loadMasterOr503(deps));
    createdKey = created;
    const token = signSelection({
      context: { master, generation }, id: randomUUID(), nowMs: deps.now(), provider,
      purpose: "pickup", tripId: inviteId, snapshot: snapshot.data,
    });
    return { label: snapshot.data.label, token, provider, attribution: snapshot.data.attribution, expiresAt: row.expires_at.getTime() };
  }, deadline).catch(error => { throw classifyUnkeyedFailure(error); });
  if (createdKey) {
    await warnIfAddressTripsExistViaPool(pool, deps,
      new RequestDeadline(75, () => new TransientFailure("DATABASE_BUSY", "Selection warning timed out.")));
  }
  return { httpStatus: 200, body };
}

export async function purgeGuestPassBatch(client: PoolClient): Promise<number> {
  const result = await client.query(`
    DELETE FROM place_passes WHERE pass_hash IN (
      SELECT pass_hash FROM place_passes
      WHERE last_used_at <= statement_timestamp() - interval '180 days'
      ORDER BY last_used_at,pass_hash LIMIT 1000 FOR UPDATE SKIP LOCKED
    )`);
  return result.rowCount ?? 0;
}

/** Opportunistic removal is independent of routing and registration results. */
export async function purgeGuestPasses(pool: Pool) {
  const deadline = new RequestDeadline(200, () => new TransientFailure("DATABASE_BUSY", "Pass cleanup timed out."));
  try {
    await withTransaction(pool, "write", async client => {
      await client.query("SELECT pg_advisory_xact_lock_shared($1::int,$2::int)", [...datasetLock]);
      await assertDataset(client);
      await purgeGuestPassBatch(client);
    }, deadline, { lockTimeoutMs: 50 });
  } catch {
    // Expiry is enforced at use even if cleanup could not run.
  }
}
