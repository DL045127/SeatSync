import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { afterAll, afterEach, beforeEach, expect, test } from "vitest";
import { probeSession } from "../../src/auth/service.ts";
import { tokenDigest } from "../../src/auth/session.ts";
import { appRole, assertLocalTarget, datasetLock, setupRole, testDatabase } from "../../src/db/local-target.ts";
import { createPool } from "../../src/db/pool.ts";
import { runSetup } from "../../src/db/setup.ts";
import { __setTransactionCommitFaultHook } from "../../src/db/transaction.ts";
import { runMaintenance } from "../../src/deployment/maintenance.ts";
import { addDriver, getTripInvitation } from "../../src/trips/service.ts";

if (existsSync(".env")) loadEnvFile();
const appUrl = process.env.TEST_DATABASE_URL!;
const setupUrl = process.env.TEST_SETUP_DATABASE_URL!;
assertLocalTarget(appUrl, testDatabase, appRole);
assertLocalTarget(setupUrl, testDatabase, setupRole);
const setup = createPool(setupUrl);
let app: ReturnType<typeof createPool>;

beforeEach(async () => {
  await runSetup(setupUrl, testDatabase, "reset");
  app = createPool(appUrl);
});
afterEach(async () => { await app.end(); });
afterAll(async () => { await setup.end(); });

async function expiredTrip() {
  return (await setup.query<{ id: string; invite_id: string }>(`INSERT INTO trips(name,destination_label,depart_at,expires_at)
    VALUES ('Expired trip','Union',now(),now()-interval '2 hours') RETURNING id,invite_id`)).rows[0];
}

function gate() {
  let open!: () => void;
  const wait = new Promise<void>(resolve => { open = resolve; });
  return { wait, open };
}

test("bounded cleanup drains a backlog, retains receipt proof, and preserves live rows", async () => {
  const earlier = (await setup.query<{ id: string; invite_id: string }>(`INSERT INTO trips(name,destination_label,depart_at)
    VALUES ('Earlier trip','Union',now()) RETURNING id,invite_id`)).rows[0];
  const requestKey = randomUUID();
  const driver = { name: "Fictional driver", zoneId: "east", seatCapacity: 1 };
  expect((await addDriver(app, earlier.invite_id, requestKey, driver, true)).httpStatus).toBe(201);
  await setup.query("UPDATE trips SET expires_at=now()-interval '2 hours' WHERE id=$1", [earlier.id]);
  await setup.query(`INSERT INTO trips(name,destination_label,depart_at,expires_at)
    SELECT 'Backlog trip','Union',now(),now()-interval '1 hour' FROM generate_series(1,300)`);
  const owner = (await setup.query<{ id: string }>(`INSERT INTO organizer_users(canonical_email,verified_at,created_at)
    VALUES ('fictional@example.test',now(),now()) RETURNING id`)).rows[0].id;
  const expiredToken = "a".repeat(43);
  const liveToken = "b".repeat(43);
  for (const [token, idleExpiry, revoked] of [[expiredToken, "-1 day", false], [liveToken, "1 day", false], ["c".repeat(43), "1 day", true]] as const) {
    await setup.query(`INSERT INTO organizer_sessions(attempt_id,token_hash,user_id,issued_at,last_activity_at,idle_expires_at,absolute_expires_at,revoked_at)
      VALUES ($1,$2,$3,now()-interval '3 days',now()-interval '2 days',now()+$4::interval,now()+interval '30 days',
              CASE WHEN $5::boolean THEN now() END)`, [randomUUID(), tokenDigest(token), owner, idleExpiry, revoked]);
  }
  await setup.query(`INSERT INTO organizer_email_challenges(id,canonical_email,key_version,code_mac,issued_at,expires_at,consumed_at,superseded_at)
    SELECT gen_random_uuid(),'fictional@example.test','1',sha256('fixture'::bytea),now()-interval '1 hour',
      CASE WHEN value = 1 THEN now()-interval '50 minutes' ELSE now()+interval '5 minutes' END,
      CASE WHEN value = 2 THEN now() END, CASE WHEN value = 3 THEN now() END
    FROM generate_series(1,4) AS value`);
  await setup.query(`INSERT INTO organizer_auth_attempts(kind,scope,subject_digest,occurred_at) VALUES
    ('issue','source',sha256('fictional'::bytea),now()-interval '25 hours'),
    ('issue','source',sha256('fictional'::bytea),now()-interval '23 hours')`);
  await setup.query(`INSERT INTO place_passes(pass_hash,provider,snapshot,last_used_at) VALUES
    ('older-fixture','fixture','{}',now()-interval '181 days'),('newer-fixture','fixture','{}',now()-interval '179 days')`);
  await setup.query(`INSERT INTO hosted_admission_windows(bucket,expires_at,hits) VALUES
    (sha256('earlier'::bytea),now()-interval '2 hours',1), (sha256('later'::bytea),now()+interval '1 minute',1)`);

  expect(await getTripInvitation(app, earlier.invite_id)).toBeUndefined();
  expect((await probeSession(app, expiredToken, null, null)).body).toEqual({ user: null });
  expect(await runMaintenance(app)).toEqual({ status: "complete", backlog: true,
    removed: { trips: 300, sessions: 2, challenges: 3, rateAttempts: 1, guestPasses: 1, admissionWindows: 1 } });
  expect(await runMaintenance(app)).toEqual({ status: "complete", backlog: false,
    removed: { trips: 1, sessions: 0, challenges: 0, rateAttempts: 0, guestPasses: 0, admissionWindows: 0 } });
  expect(await runMaintenance(app)).toEqual({ status: "complete", backlog: false,
    removed: { trips: 0, sessions: 0, challenges: 0, rateAttempts: 0, guestPasses: 0, admissionWindows: 0 } });
  expect((await setup.query(`SELECT payload_state, trip_id, response_json FROM mutation_receipts WHERE request_key=$1`, [requestKey])).rows)
    .toEqual([{ payload_state: "expired", trip_id: null, response_json: null }]);
  expect((await setup.query(`SELECT 1 FROM expired_trip_scopes WHERE invite_digest=sha256(convert_to('expired-invite-v1:' || $1,'UTF8'))`,
    [earlier.invite_id])).rowCount).toBe(1);
  expect(await addDriver(app, earlier.invite_id, requestKey, driver, true)).toMatchObject({
    httpStatus: 410, replayed: true, body: { operation: { key: requestKey, outcome: "expired" } },
  });
  expect((await setup.query("SELECT token_hash FROM organizer_sessions")).rows).toEqual([{ token_hash: tokenDigest(liveToken) }]);
});

test("overlapping invocations and offline dataset maintenance skip without waiting", async () => {
  await expiredTrip();
  const barrier = gate();
  const release = gate();
  const clear = __setTransactionCommitFaultHook(async () => {
    clear();
    barrier.open();
    await release.wait;
  });
  const first = runMaintenance(app);
  try {
    await Promise.race([barrier.wait, first.then(() => { throw new Error("Maintenance missed commit barrier"); })]);
    expect(await runMaintenance(app)).toEqual({ status: "already_running" });
  } finally {
    release.open();
    clear();
    expect(await first).toMatchObject({ status: "complete", removed: { trips: 1 } });
  }
  const guard = await setup.connect();
  try {
    await guard.query("BEGIN");
    await guard.query("SELECT pg_advisory_xact_lock($1::int,$2::int)", [...datasetLock]);
    expect(await runMaintenance(app)).toEqual({ status: "dataset_busy" });
  } finally {
    await guard.query("ROLLBACK");
    guard.release();
  }
});

test("locked trips remain in the backlog and an aborted transaction can be retried", async () => {
  const trip = await expiredTrip();
  const guard = await setup.connect();
  try {
    await guard.query("BEGIN");
    await guard.query("SELECT id FROM trips WHERE id=$1 FOR UPDATE", [trip.id]);
    expect(await runMaintenance(app)).toMatchObject({ status: "complete", backlog: true, removed: { trips: 0 } });
  } finally {
    await guard.query("ROLLBACK");
    guard.release();
  }
  const clear = __setTransactionCommitFaultHook(async () => { throw new Error("Injected cleanup failure"); });
  try {
    await expect(runMaintenance(app)).rejects.toThrow("Injected cleanup failure");
  } finally { clear(); }
  expect((await setup.query("SELECT 1 FROM trips WHERE id=$1", [trip.id])).rowCount).toBe(1);
  expect(await runMaintenance(app)).toMatchObject({ status: "complete", backlog: false, removed: { trips: 1 } });
});
