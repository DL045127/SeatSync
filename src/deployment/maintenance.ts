import type { Pool } from "pg";
import { sweepRateAttempts } from "../auth/limits.ts";
import { purgeAuthBatch } from "../auth/service.ts";
import { TransientFailure } from "../contracts/errors.ts";
import { assertDataset } from "../db/dataset.ts";
import { RequestDeadline } from "../db/deadline.ts";
import { datasetLock } from "../db/local-target.ts";
import { withTransaction } from "../db/transaction.ts";
import { purgeGuestPassBatch } from "../locations/place-passes.ts";
import { purgeExpiredTripBatch } from "../trips/expiry.ts";

const maintenanceLock = [1196575044, 2] as const;
const maxBatches = 3;

async function drain(batch: () => Promise<number>): Promise<number> {
  let total = 0;
  for (let attempt = 0; attempt < maxBatches; attempt++) {
    const removed = await batch();
    total += removed;
    if (removed === 0) break;
  }
  return total;
}

/** One bounded transaction makes duplicate or failed schedule deliveries safe to repeat. */
export function runMaintenance(pool: Pool, signal?: AbortSignal) {
  const deadline = new RequestDeadline(20_000, () => new TransientFailure(
    "DATABASE_BUSY", "Scheduled cleanup reached its time budget.",
  ), signal);
  return withTransaction(pool, "write", async client => {
    const dataset = await client.query<{ acquired: boolean }>(
      "SELECT pg_try_advisory_xact_lock_shared($1::int,$2::int) AS acquired", [...datasetLock],
    );
    if (!dataset.rows[0].acquired) return { status: "dataset_busy" } as const;
    const job = await client.query<{ acquired: boolean }>(
      "SELECT pg_try_advisory_xact_lock($1::int,$2::int) AS acquired", [...maintenanceLock],
    );
    if (!job.rows[0].acquired) return { status: "already_running" } as const;
    await assertDataset(client);

    // The database purge retains receipt and invite expiry proof before deleting trips.
    const trips = await drain(() => purgeExpiredTripBatch(client));
    let challenges = 0;
    let sessions = 0;
    await drain(async () => {
      const batch = await purgeAuthBatch(client);
      challenges += batch.challenges;
      sessions += batch.sessions;
      return batch.challenges + batch.sessions;
    });
    const guestPasses = await drain(() => purgeGuestPassBatch(client));
    const rateAttempts = await drain(() => sweepRateAttempts(client, 10));
    const admissionWindows = await drain(async () => {
      const result = await client.query(`DELETE FROM hosted_admission_windows WHERE bucket IN (
        SELECT bucket FROM hosted_admission_windows
        WHERE expires_at <= statement_timestamp() - interval '1 hour'
        ORDER BY expires_at, bucket LIMIT 1000 FOR UPDATE SKIP LOCKED
      )`);
      return result.rowCount ?? 0;
    });

    // Locked rows and overflow stay eligible for a future run.
    const { rows: [{ backlog }] } = await client.query<{ backlog: boolean }>(`
      SELECT EXISTS(SELECT 1 FROM trips WHERE expires_at <= statement_timestamp())
          OR EXISTS(SELECT 1 FROM organizer_email_challenges WHERE expires_at <= statement_timestamp()
                    OR consumed_at IS NOT NULL OR superseded_at IS NOT NULL)
          OR EXISTS(SELECT 1 FROM organizer_sessions WHERE idle_expires_at <= statement_timestamp()
                    OR absolute_expires_at <= statement_timestamp() OR revoked_at IS NOT NULL)
          OR EXISTS(SELECT 1 FROM organizer_auth_attempts WHERE occurred_at <= statement_timestamp() - interval '24 hours')
          OR EXISTS(SELECT 1 FROM place_passes WHERE last_used_at <= statement_timestamp() - interval '180 days')
          OR EXISTS(SELECT 1 FROM hosted_admission_windows WHERE expires_at <= statement_timestamp() - interval '1 hour')
        AS backlog
    `);
    return { status: "complete", backlog, removed: { trips, challenges, sessions, rateAttempts, guestPasses, admissionWindows } } as const;
  }, deadline, { lockTimeoutMs: 250 });
}
