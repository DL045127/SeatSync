import { Pool, type PoolClient } from "pg";
import { assertDataset } from "./dataset.ts";
import { appRole, assertLocalTarget, datasetLock, demoDatabase, testDatabase } from "./local-target.ts";
import { withTransaction } from "./transaction.ts";
import { validateDeploymentEnvironment } from "../deployment/config.ts";
import { hostedDatabaseUrl } from "./hosted-target.ts";

export function createPool(connectionString: string, max = 5, hosted = false): Pool {
  const pool = new Pool({
    connectionString, max, connectionTimeoutMillis: hosted ? 10_000 : 2_000,
    ...(hosted && { idleTimeoutMillis: 5_000 }),
  });
  pool.on("error", () => console.error("An idle PostgreSQL connection failed."));
  return pool;
}

const globals = globalThis as typeof globalThis & { groupRidePool?: Pool };

export function appDatabaseUrl(): string {
  const mode = validateDeploymentEnvironment();
  if (mode !== "local") return hostedDatabaseUrl(process.env, mode, "runtime");
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required.");
  const database = process.env.GROUPRIDE_USE_TEST_DATABASE === "1" ? testDatabase : demoDatabase;
  assertLocalTarget(url, database, appRole);
  return url;
}

export function appPool(): Pool {
  if (!globals.groupRidePool) {
    const hosted = validateDeploymentEnvironment() !== "local";
    globals.groupRidePool = createPool(appDatabaseUrl(), hosted ? 2 : 5, hosted);
  }
  return globals.groupRidePool;
}

/**
 * Test-only: end and clear the cached app pool so the next appPool() builds a
 * fresh one. Keeps each integration test's app sessions out of the next test's
 * offline reset (ISSUE-018). No production caller uses this.
 */
export async function __resetAppPoolForTests(): Promise<void> {
  const existing = globals.groupRidePool;
  globals.groupRidePool = undefined;
  if (existing) await existing.end();
}

export function withAppTransaction<T>(
  mode: "read" | "write",
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  return withTransaction(appPool(), mode, async (client) => {
    await client.query("SELECT pg_advisory_xact_lock_shared($1::int, $2::int)", [...datasetLock]);
    await assertDataset(client);
    return work(client);
  });
}
