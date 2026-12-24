import type { Pool, PoolClient } from "pg";
import { audit } from "../auth/audit.ts";
import { assertDataset } from "./dataset.ts";
import { hostedDatabaseName, type HostedEnvironment } from "./hosted-target.ts";
import { appRole, datasetLock, setupRole } from "./local-target.ts";
import { migrateDataset, verifyMigrationLedger } from "./setup.ts";
import { withTransaction } from "./transaction.ts";

async function assertHostedIdentity(client: PoolClient, environment: HostedEnvironment, role: typeof setupRole | typeof appRole) {
  const { rows: [identity] } = await client.query<{ valid: boolean }>(`
    SELECT current_database() = $1 AND current_user = $2 AND session_user = $2
      AND current_setting('server_version_num')::int / 10000 = 18
      AND pg_get_userbyid(d.datdba) = $3
      AND r.rolcanlogin AND NOT (r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls)
      AND NOT EXISTS (SELECT 1 FROM pg_auth_members m WHERE m.member = r.oid)
      AS valid
    FROM pg_database d CROSS JOIN pg_roles r
    WHERE d.datname = current_database() AND r.rolname = current_user
  `, [hostedDatabaseName(environment), role, setupRole]);
  if (!identity?.valid) throw new Error("Hosted database name, PostgreSQL version, ownership or role does not match.");
}

export async function migrateHostedDatabase(pool: Pool, environment: HostedEnvironment) {
  const applied = await withTransaction(pool, "write", async client => {
    await assertHostedIdentity(client, environment, setupRole);
    const { rows: [lock] } = await client.query<{ acquired: boolean }>(
      "SELECT pg_try_advisory_xact_lock($1::int, $2::int) AS acquired", [...datasetLock],
    );
    if (!lock.acquired) throw new Error("Database is busy. Drain application traffic before migrating.");
    const { rows: [sessions] } = await client.query<{ present: boolean }>(`
      SELECT EXISTS (
        SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND usename = $1
      ) AS present
    `, [appRole]);
    if (sessions.present) throw new Error("Disconnect the runtime role before migrating.");
    // The shipped migrations use unqualified names and explicit grants.
    await client.query("SET LOCAL search_path = public");
    const count = await migrateDataset(client);
    await client.query("GRANT SELECT ON public.schema_migrations TO groupride_app");
    return count;
  });
  audit("migration", 200, applied);
  return applied;
}

/** Verify through the same pool and role that will serve hosted requests. */
export async function checkHostedDatabase(pool: Pool, environment: HostedEnvironment) {
  return withTransaction(pool, "read", async client => {
    await assertHostedIdentity(client, environment, appRole);
    await client.query("SELECT pg_advisory_xact_lock_shared($1::int, $2::int)", [...datasetLock]);
    await client.query("SET LOCAL search_path = public");
    const { rows: [excess] } = await client.query<{ allowed: boolean }>(`
      SELECT has_database_privilege(current_database(), 'CREATE,TEMP')
        OR has_schema_privilege('public', 'CREATE')
        OR has_table_privilege('public.schema_migrations', 'INSERT,UPDATE,DELETE,TRUNCATE')
        OR EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public'
          AND has_table_privilege(format('%I.%I', schemaname, tablename), 'TRUNCATE'))
        AS allowed
    `);
    if (excess.allowed) throw new Error("Hosted runtime role has setup or destructive privileges.");
    const migrations = await verifyMigrationLedger(client);
    await assertDataset(client);
    await client.query(`
      SELECT s.id, t.organizer_id, r.auth_scope, e.invite_digest
      FROM organizer_sessions s, trips t, mutation_receipts r, expired_trip_scopes e
      LIMIT 0
    `);
    return migrations;
  });
}
