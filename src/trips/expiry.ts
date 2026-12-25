import type { Pool, PoolClient } from "pg";
import { assertDataset } from "../db/dataset.ts";
import { datasetLock } from "../db/local-target.ts";
import { createPool } from "../db/pool.ts";
import { withTransaction } from "../db/transaction.ts";

export async function purgeExpiredTripBatch(client: PoolClient): Promise<number> {
  const result = await client.query<{ removed: number }>("SELECT public.purge_expired_trips() AS removed");
  return result.rows[0].removed;
}

export async function purgeExpiredTrips(pool: Pool): Promise<number> {
  return withTransaction(pool, "write", async client => {
    const lock = await client.query<{ acquired: boolean }>(
      "SELECT pg_try_advisory_xact_lock_shared($1::int, $2::int) AS acquired", [...datasetLock],
    );
    if (!lock.rows[0].acquired) return 0;
    await assertDataset(client);
    return purgeExpiredTripBatch(client);
  });
}

const runtime = globalThis as typeof globalThis & { groupRideExpiryStartup?: Promise<void> };

export function startTripExpiry(databaseUrl: string): Promise<void> {
  async function sweep() {
    const pool = createPool(databaseUrl, 1);
    try {
      await purgeExpiredTrips(pool);
    } catch {
      console.error("Expired trip cleanup failed. It will retry on the next scheduled run.");
    } finally {
      await pool.end();
      setTimeout(sweep, 60_000).unref();
    }
  }
  runtime.groupRideExpiryStartup ??= sweep();
  return runtime.groupRideExpiryStartup;
}
