import { createPool } from "../db/pool.ts";
import { clearFixtureMail } from "./mail.ts";
import { authConfig, assertAuthLaunch } from "./config.ts";
import { authTransaction, bindAuthConfig, sweepAuth } from "./service.ts";

const runtime = globalThis as typeof globalThis & { groupRideAuthStartup?: Promise<void> };
export function startAuth(databaseUrl: string, hosted = false): Promise<void> {
  async function initialize() {
    const config = authConfig();
    if (!hosted) assertAuthLaunch(config);
    if (config.mode === "fixture") await clearFixtureMail();
    const pool = createPool(databaseUrl, 1, hosted);
    try {
      await authTransaction(pool, "write", async client => {
        // Confirm that authentication migrations and the role are ready even
        // when mail is deliberately disabled.
        // Migration 015 alone allows login but cannot enforce ownership.
        // Check the app role's access through the final expiry migration too.
        await client.query(`
          SELECT s.id, t.organizer_id, r.auth_scope, e.invite_digest
          FROM organizer_sessions s, trips t, mutation_receipts r, expired_trip_scopes e
          LIMIT 0
        `);
        if (hosted) await client.query("SELECT hits FROM hosted_admission_windows LIMIT 0");
        if (config.mode !== "off") await bindAuthConfig(client, config);
      });
      if (!hosted) await sweepAuth(pool);
    } finally { await pool.end(); }
    if (hosted) return;
    const sweep = async () => {
      const cleanup = createPool(databaseUrl, 1);
      try { await sweepAuth(cleanup); }
      catch { console.error("Authentication cleanup failed; will retry."); }
      finally { await cleanup.end(); setTimeout(sweep, 60_000).unref(); }
    };
    setTimeout(sweep, 60_000).unref();
  }
  runtime.groupRideAuthStartup ??= initialize().catch((error: unknown) => {
    if (hosted) {
      delete runtime.groupRideAuthStartup;
      // PostgreSQL connection errors can contain deployment details.
      throw new Error("Hosted authentication startup could not verify the configured database.");
    }
    throw error;
  });
  return runtime.groupRideAuthStartup;
}
