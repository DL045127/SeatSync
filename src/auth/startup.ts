import { createPool } from "../db/pool.ts";
import { clearFixtureMail } from "./mail.ts";
import { authConfig, assertAuthLaunch } from "./config.ts";
import { authTransaction, bindAuthConfig, sweepAuth } from "./service.ts";

const runtime = globalThis as typeof globalThis & { groupRideAuthStartup?: Promise<void> };
export function startAuth(databaseUrl: string): Promise<void> {
  async function initialize() {
    const config = authConfig();
    assertAuthLaunch(config);
    if (config.mode === "fixture") await clearFixtureMail();
    const pool = createPool(databaseUrl, 1);
    try {
      await authTransaction(pool, "write", async client => {
        // Confirm that authentication migrations and the role are ready even
        // when mail is deliberately disabled.
        await client.query("SELECT id FROM organizer_sessions LIMIT 0");
        if (config.mode !== "off") await bindAuthConfig(client, config);
      });
      await sweepAuth(pool);
    } finally { await pool.end(); }
    const sweep = async () => {
      const cleanup = createPool(databaseUrl, 1);
      try { await sweepAuth(cleanup); }
      catch { console.error("Authentication cleanup failed; will retry."); }
      finally { await cleanup.end(); setTimeout(sweep, 60_000).unref(); }
    };
    setTimeout(sweep, 60_000).unref();
  }
  runtime.groupRideAuthStartup ??= initialize();
  return runtime.groupRideAuthStartup;
}
