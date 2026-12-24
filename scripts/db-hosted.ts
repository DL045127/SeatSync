import { performance } from "node:perf_hooks";
import { deploymentEnvironment } from "../src/deployment/config.ts";
import { hostedDatabaseUrl } from "../src/db/hosted-target.ts";
import { checkHostedDatabase, migrateHostedDatabase } from "../src/db/hosted-setup.ts";
import { createPool } from "../src/db/pool.ts";

async function main() {
  const [action, ...extra] = process.argv.slice(2);
  if (extra.length || (action !== "migrate" && action !== "check")) {
    throw new Error("Expected: npm run db:hosted -- <migrate|check>");
  }
  const mode = deploymentEnvironment();
  if (mode === "local") throw new Error("Select staging or production explicitly for hosted database commands.");
  const migration = action === "migrate";
  const url = hostedDatabaseUrl(process.env, mode, migration ? "migration" : "runtime");
  const pool = createPool(url, migration ? 1 : 2, true);
  try {
    if (migration) {
      const applied = await migrateHostedDatabase(pool, mode);
      console.log(`Hosted migrations applied: ${applied}. Zone dataset verified.`);
    } else {
      const start = performance.now();
      const checked = await checkHostedDatabase(pool, mode);
      console.log(`Hosted runtime verified ${checked} migrations and the zone dataset in ${Math.round(performance.now() - start)} ms.`);
    }
  } finally {
    await pool.end();
  }
}

main().catch(() => {
  // Driver errors can include provider hostnames, role names or other details.
  console.error("Hosted database operation failed. Check the selected target, role grants, ledger and maintenance window.");
  process.exitCode = 1;
});
