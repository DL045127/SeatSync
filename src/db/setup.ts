import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import type { PoolClient } from "pg";
import demoTrip from "../../data/demo-trip.json" with { type: "json" };
import { assertDataset, canonicalDataset } from "./dataset.ts";
import { appRole, assertLocalTarget, datasetLock, type LocalDatabase, setupRole } from "./local-target.ts";
import { createPool } from "./pool.ts";
import { withTransaction } from "./transaction.ts";
import { assertBoundAuthConfig, authConfig, keyFingerprint, type BoundAuthConfig } from "../auth/config.ts";
import { audit } from "../auth/audit.ts";

const migrationDirectory = new URL("../../db/migrations/", import.meta.url);

async function migrationFiles() {
  return (await readdir(migrationDirectory)).filter((name) => /^\d{3}_\w+\.sql$/.test(name)).sort();
}

async function migrationLedger(client: PoolClient) {
  const applied = await client.query<{ name: string; checksum: string }>("SELECT name, checksum FROM schema_migrations");
  return new Map(applied.rows.map(({ name, checksum }) => [name, checksum]));
}

async function migrate(client: PoolClient) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY,
      checksum text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  const checksums = await migrationLedger(client);
  const files = await migrationFiles();
  if (files.length === 0 || [...checksums.keys()].some(name => !files.includes(name))) {
    throw new Error("Database migration files are missing.");
  }
  for (const name of files) {
    const sql = await readFile(new URL(name, migrationDirectory), "utf8");
    const checksum = createHash("sha256").update(sql).digest("hex");
    if (checksums.has(name)) {
      if (checksums.get(name) !== checksum) throw new Error(`Applied migration changed: ${name}`);
      continue;
    }
    await client.query(sql);
    await client.query("INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)", [name, checksum]);
  }
  return { fresh: checksums.size === 0, applied: files.length - checksums.size };
}

async function seed(client: PoolClient): Promise<void> {
  for (const { id, label } of canonicalDataset.zones) {
    await client.query("INSERT INTO zones (id, label) VALUES ($1, $2)", [id, label]);
  }
  for (const { driver_zone_id, passenger_zone_id, cost } of canonicalDataset.costs) {
    await client.query(
      "INSERT INTO zone_costs (driver_zone_id, passenger_zone_id, cost) VALUES ($1, $2, $3)",
      [driver_zone_id, passenger_zone_id, cost],
    );
  }
}

/** The caller must have acquired the offline migration lock and verified the target. */
export async function migrateDataset(client: PoolClient) {
  const migration = await migrate(client);
  if (migration.fresh) await seed(client);
  await assertDataset(client);
  return migration.applied;
}

export async function verifyMigrationLedger(client: PoolClient) {
  const applied = await migrationLedger(client);
  const files = await migrationFiles();
  if (!files.length || applied.size !== files.length) throw new Error("Database migration ledger is incomplete or unexpected.");
  for (const name of files) {
    const sql = await readFile(new URL(name, migrationDirectory), "utf8");
    if (applied.get(name) !== createHash("sha256").update(sql).digest("hex")) {
      throw new Error(`Database migration ledger differs for ${name}.`);
    }
  }
  return applied.size;
}

export async function runSetup(
  url: string,
  database: LocalDatabase,
  action: "migrate" | "reset" | "rotate-auth",
): Promise<string | undefined> {
  assertLocalTarget(url, database, setupRole);
  const pool = createPool(url, 1);
  try {
    let applied = 0;
    const result = await withTransaction(pool, "write", async (client) => {
      const identity = await client.query<{ valid: boolean }>(`
        SELECT EXISTS (
          SELECT 1 FROM groupride_local.designation
          WHERE name = $1 AND name = current_database() AND current_user = $2
        ) AS valid
      `, [database, setupRole]);
      if (!identity.rows[0]?.valid) throw new Error("Database lacks the matching local setup designation.");

      const lock = await client.query<{ acquired: boolean }>(
        "SELECT pg_try_advisory_xact_lock($1::int, $2::int) AS acquired", [...datasetLock],
      );
      if (!lock.rows[0]?.acquired) throw new Error("Database is busy. Stop the app and retry setup.");

      const sessions = await client.query<{ present: boolean }>(`
        SELECT EXISTS (
          SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND usename = $1
        ) AS present
      `, [appRole]);
      if (sessions.rows[0]?.present) throw new Error("Stop the app and disconnect app clients before setup.");

      if (action === "migrate" || action === "rotate-auth") {
        applied = await migrateDataset(client);
        if (action === "rotate-auth") {
          const config = authConfig();
          if (config.mode === "off") throw new Error("Enable the existing mail mode for rotation.");
          const existing = (await client.query<BoundAuthConfig>("SELECT * FROM organizer_auth_config FOR UPDATE")).rows[0];
          if (!existing || existing.mail_mode !== config.mode) throw new Error("Rotation requires the existing bound dataset mail mode.");
          const now = (await client.query<{now:Date}>("SELECT clock_timestamp() AS now")).rows[0].now;
          const otpFingerprint = keyFingerprint(config.otpKey);
          const rateFingerprint = keyFingerprint(config.rateKey);
          const rotateOtp = existing.otp_fingerprint !== otpFingerprint;
          const otpVersionChanged = existing.otp_version !== config.otpVersion;
          if (rotateOtp !== otpVersionChanged) {
            throw new Error("OTP rotation requires both a new key and a new version.");
          }
          const proposed = { ...existing, otp_version: config.otpVersion, otp_fingerprint: otpFingerprint };
          if (existing.rate_fingerprint !== rateFingerprint) {
            if (existing.rate_version === config.rateVersion || (existing.rotation_deadline && existing.rotation_deadline > now)) {
              throw new Error("Rate key rotation requires a new version and completed prior overlap.");
            }
            const hasPrevious = config.previousRateKey && config.previousRateVersion === existing.rate_version
              && keyFingerprint(config.previousRateKey) === existing.rate_fingerprint;
            if (!hasPrevious) {
              const active = (await client.query<{active:boolean}>(`SELECT EXISTS (
                SELECT 1 FROM organizer_auth_attempts WHERE occurred_at > $1::timestamptz - interval '24 hours') AS active`, [now])).rows[0].active;
              if (active) throw new Error("Previous rate key required until all admitted events age out.");
            }
            proposed.rate_version = config.rateVersion;
            proposed.rate_fingerprint = rateFingerprint;
            proposed.previous_rate_version = hasPrevious ? existing.rate_version : null;
            proposed.previous_rate_fingerprint = hasPrevious ? existing.rate_fingerprint : null;
            proposed.rotation_deadline = hasPrevious ? new Date(now.getTime() + 86400000) : null;
          } else if (existing.rate_version !== config.rateVersion) throw new Error("Rate version change requires a new key.");
          // The same predicate used at runtime checks the complete resulting
          // configuration before superseding challenges or changing key state.
          assertBoundAuthConfig(config, proposed, now);
          if (rotateOtp) {
            await client.query("UPDATE organizer_email_challenges SET superseded_at = $1 WHERE consumed_at IS NULL AND superseded_at IS NULL", [now]);
          }
          await client.query(`UPDATE organizer_auth_config SET otp_version=$1,otp_fingerprint=$2,
            rate_version=$3,rate_fingerprint=$4,previous_rate_version=$5,previous_rate_fingerprint=$6,rotation_deadline=$7 WHERE singleton`,
            [proposed.otp_version, proposed.otp_fingerprint, proposed.rate_version, proposed.rate_fingerprint,
              proposed.previous_rate_version, proposed.previous_rate_fingerprint, proposed.rotation_deadline]);
        }
        return;
      }

      applied = (await migrate(client)).applied;
      await client.query(`
        TRUNCATE hosted_admission_windows, expired_trip_scopes, organizer_sessions, organizer_email_challenges, organizer_auth_attempts, organizer_auth_config, organizer_users,
          assignments, match_previews, drivers, ride_requests, participant_location_history, trips, mutation_receipts,
          travel_times, saved_places, saved_place_deletions, place_passes, workspace_sessions, workspaces, zone_costs, zones
      `);
      await seed(client);
      const trip = await client.query<{ id: string }>(
        "INSERT INTO trips (name, destination_label, depart_at) VALUES ($1, $2, $3) RETURNING id",
        [demoTrip.name, demoTrip.destinationLabel, demoTrip.departAt],
      );
      // Selection tokens are signed under the dataset generation. Replacing it
      // in THIS transaction gives data, receipts and token validity one commit
      // boundary: a rolled-back or lost-acknowledgement reset leaves either the
      // old data with the old generation or the new data with the new one.
      // Reset itself writes no files (docs/ARCHITECTURE-v2.md section 3).
      await client.query("UPDATE dataset_generation SET generation = gen_random_uuid()");
      return trip.rows[0].id;
    });
    if (action === "migrate" || applied) audit("migration", 200, applied);
    return result;
  } finally {
    await pool.end();
  }
}
