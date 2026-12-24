// Disposable PostgreSQL rehearsal. This process never reads a deployment URL.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { checkHostedDatabase, migrateHostedDatabase } from "../src/db/hosted-setup.ts";
import { datasetLock } from "../src/db/local-target.ts";
import { createPool } from "../src/db/pool.ts";

const name = `groupride-hosted-check-${randomUUID().slice(0, 8)}`;
const database = "groupride_staging";
const restore = "groupride_restore_check";
const password = "fictional-rehearsal-only";

function docker(...args: string[]) {
  return execFileSync("docker", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

function sql(target: string, statement: string) {
  return docker("exec", name, "psql", "-XAt", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", target, "-c", statement);
}

async function main() {
  docker("run", "--rm", "-d", "--name", name, "-p", "127.0.0.1::5432",
    "-e", `POSTGRES_PASSWORD=${password}`, "postgres:18.7-bookworm");
  try {
    const bound = /^127\.0\.0\.1:(\d+)$/.exec(docker("port", name, "5432/tcp"));
    assert.ok(bound, "Expected an isolated loopback listener.");
    const url = (role: string) => `postgresql://${role}:${password}@127.0.0.1:${bound[1]}/${database}`;
    const admin = createPool(url("postgres").replace(`/${database}`, "/postgres"), 1);
    try {
      // Wait on TCP so we don't connect to the temporary init server.
      for (let attempt = 0; ; attempt++) {
        try { await admin.query("SELECT 1"); break; }
        catch (error) {
          if (attempt >= 30) throw error;
          await delay(250);
        }
      }
    } finally {
      await admin.end();
    }
    sql("postgres", `CREATE ROLE groupride_setup LOGIN PASSWORD '${password}'; CREATE ROLE groupride_app LOGIN PASSWORD '${password}'`);
    sql("postgres", `CREATE DATABASE ${database} OWNER groupride_setup`);
    sql("postgres", `REVOKE ALL ON DATABASE ${database} FROM PUBLIC; GRANT CONNECT ON DATABASE ${database} TO groupride_app`);
    sql(database, "REVOKE CREATE ON SCHEMA public FROM PUBLIC; GRANT USAGE ON SCHEMA public TO groupride_app");

    const setup = createPool(url("groupride_setup"), 1, true);
    const app = createPool(url("groupride_app"), 2, true);
    try {
      await assert.rejects(migrateHostedDatabase(setup, "production"), /does not match/);
      assert.equal(await migrateHostedDatabase(setup, "staging"), 18);
      assert.equal(await migrateHostedDatabase(setup, "staging"), 0);
      await assert.rejects(migrateHostedDatabase(app, "staging"), /does not match/);
      assert.equal(await checkHostedDatabase(app, "staging"), 18);
      await assert.rejects(migrateHostedDatabase(setup, "staging"), /Disconnect the runtime role/);
      const held = await app.connect();
      try {
        await held.query("BEGIN");
        await held.query("SELECT pg_advisory_xact_lock_shared($1::int, $2::int)", [...datasetLock]);
        await assert.rejects(migrateHostedDatabase(setup, "staging"), /Database is busy/);
      } finally {
        await held.query("ROLLBACK");
        held.release();
      }
      await assert.rejects(app.query("CREATE TABLE unauthorized (id int)"), { code: "42501" });
      await assert.rejects(app.query("TRUNCATE trips"), { code: "42501" });
      await assert.rejects(app.query("UPDATE schema_migrations SET checksum = 'forbidden'"), { code: "42501" });
      const user = await app.query("INSERT INTO organizer_users(canonical_email,verified_at,created_at) VALUES ('fixture@example.test',now(),now()) RETURNING id");
      const trip = await app.query("INSERT INTO trips(name,destination_label,depart_at,organizer_id) VALUES ('Backup trip','Union','2099-01-01',$1) RETURNING id",
        [user.rows[0].id]);
      const key = randomUUID();
      await app.query(`
        INSERT INTO mutation_receipts(request_key,request_fingerprint,outcome,http_status,response_json,trip_id,auth_scope,organizer_id)
        VALUES ($1,'fictional-backup-receipt','applied',201,$2,$3,'organizer',$4)
      `, [key, JSON.stringify({ id: trip.rows[0].id, mutationVersion: 0, operation: { key, outcome: "applied" } }),
        trip.rows[0].id, user.rows[0].id]);
      const checksum = (await setup.query("SELECT checksum FROM schema_migrations ORDER BY name DESC LIMIT 1")).rows[0].checksum;
      await setup.query("UPDATE schema_migrations SET checksum = 'drift' WHERE name LIKE '018%'");
      await assert.rejects(checkHostedDatabase(app, "staging"), /ledger differs/);
      await setup.query("UPDATE schema_migrations SET checksum = $1 WHERE name LIKE '018%'", [checksum]);
    } finally {
      await app.end();
      await setup.end();
    }
    docker("exec", name, "pg_dump", "-Fc", "-U", "groupride_setup", "-f", "/tmp/hosted.dump", database);
    sql("postgres", `CREATE DATABASE ${restore} OWNER groupride_setup`);
    docker("exec", name, "pg_restore", "--single-transaction", "--exit-on-error", "-U", "groupride_setup",
      "-d", restore, "/tmp/hosted.dump");
    for (const statement of [
      "SELECT name, checksum FROM schema_migrations ORDER BY name",
      "SELECT name, organizer_id FROM trips",
      "SELECT request_key, response_json, organizer_id FROM mutation_receipts",
      "SELECT driver_zone_id, passenger_zone_id, cost FROM zone_costs ORDER BY 1, 2",
      "SELECT has_table_privilege('groupride_app','trips','INSERT'), has_table_privilege('groupride_app','trips','TRUNCATE')",
    ]) assert.equal(sql(restore, statement), sql(database, statement));
    console.log("PostgreSQL 18 hosted migration, target and role guards, runtime access and portable restore passed.");
  } finally {
    docker("stop", name);
  }
}

await main();
