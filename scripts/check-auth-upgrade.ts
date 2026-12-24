import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { startAuth } from "../src/auth/startup.ts";
import type { EnabledAuthConfig } from "../src/auth/config.ts";
import type { OrganizerCaller } from "../src/auth/authorization.ts";
import { requestCode, verifyCode } from "../src/auth/service.ts";
import { testDatabase } from "../src/db/local-target.ts";
import { createPool } from "../src/db/pool.ts";
import { runSetup } from "../src/db/setup.ts";
import { claimTrip, getTripSnapshot } from "../src/trips/service.ts";
import { commitPreview } from "../src/trips/commit.ts";

const fixture = {
  trip: "10000000-0000-4000-8000-000000000001",
  invitation: "10000000-0000-4000-8000-000000000002",
  rejection: "10000000-0000-4000-8000-000000000004",
  driver: "10000000-0000-4000-8000-000000000005",
  passenger: "10000000-0000-4000-8000-000000000007",
  preview: "10000000-0000-4000-8000-000000000009",
  save: "10000000-0000-4000-8000-000000000010",
};
const setupUrl = "postgresql://groupride_setup:local_setup@127.0.0.1:55432/groupride_test";
const appUrl = "postgresql://groupride_app:isolated_replacement@127.0.0.1:55432/groupride_test";
const config: EnabledAuthConfig = {
  mode: "fixture", origin: "http://127.0.0.1:3000", cookieName: "local-fixture", secure: false,
  otpVersion: "1", otpKey: randomBytes(32), rateVersion: "1", rateKey: randomBytes(32),
};

async function main() {
  assert.equal(process.env.GROUPRIDE_ISOLATED_UPGRADE, "1", "Use the disposable check-auth-upgrade.sh harness.");
  const setup = createPool(setupUrl, 1);
  try {
    // Positive interface to the restored baseline, plus a guard against
    // accidentally running this test against another designated environment.
    const baseline = await setup.query("SELECT name FROM schema_migrations ORDER BY name");
    assert.equal(baseline.rowCount, 14);
    assert.equal(baseline.rows.at(-1)?.name, "014_trip_details.sql");
    assert.equal((await setup.query("SELECT id FROM trips WHERE id=$1 AND committed_preview_id=$2",
      [fixture.trip, fixture.preview])).rowCount, 1);
    // Stop after the session tables exist, before ownership and receipt migrations.
    const name = "015_organizer_accounts.sql";
    const sql = await readFile(new URL("../db/migrations/" + name, import.meta.url), "utf8");
    await setup.query(sql);
    await setup.query("INSERT INTO schema_migrations(name,checksum) VALUES ($1,$2)",
      [name, createHash("sha256").update(sql).digest("hex")]);
  } finally { await setup.end(); }

  await assert.rejects(startAuth(appUrl), { code: "42P01" });

  await runSetup(setupUrl, testDatabase, "migrate");
  // Also verifies the applied checksum path against the same files.
  await runSetup(setupUrl, testDatabase, "migrate");
  const ledger = createPool(setupUrl, 1);
  try {
    const expected = (await readdir(new URL("../db/migrations/", import.meta.url))).filter(name => name.endsWith(".sql")).sort();
    const rows = (await ledger.query("SELECT name FROM schema_migrations ORDER BY name")).rows;
    assert.deepEqual(rows.map(row => row.name), expected);
    const redacted = (await ledger.query(
      "SELECT payload_state,response_json FROM mutation_receipts WHERE request_key=$1", [fixture.rejection],
    )).rows[0];
    assert.deepEqual(redacted, { payload_state: "redacted", response_json: null });
  } finally { await ledger.end(); }

  const app = createPool(appUrl, 1);
  async function organizer(email: string): Promise<OrganizerCaller> {
    let code = "";
    const issued = await requestCode(app, config, async message => { code = message.code; }, undefined,
      { email, expectedInstance: null });
    assert.equal(issued.status, 202);
    const login = await verifyCode(app, config, undefined, {
      email, expectedInstance: null, code, attemptId: randomUUID(),
      challengeId: (issued.body as { challengeId: string }).challengeId,
    });
    assert.equal(login.status, 200);
    const session = login.body as { instance: string; user: { id: string } };
    assert.ok(login.cookie);
    return { scope: "organizer", token: login.cookie.token, instance: session.instance, organizerId: session.user.id };
  }
  try {
    const legacy = await getTripSnapshot(app, fixture.trip);
    assert.ok(legacy);
    assert.equal(legacy.inviteId, fixture.invitation);
    assert.equal(legacy.status, "assigned");
    assert.equal(legacy.drivers.length, 2);
    assert.equal(legacy.requests.length, 2);
    assert.deepEqual(legacy.assignments, [{ driverId: fixture.driver, requestId: fixture.passenger, pickupCost: 7 }]);
    const owner = await organizer("restore-owner@example.test");
    const other = await organizer("restore-other@example.test");
    const claimKey = randomUUID();
    assert.equal((await claimTrip(app, fixture.trip, claimKey, { caller: owner })).httpStatus, 200);
    assert.equal((await claimTrip(app, fixture.trip, claimKey, { caller: owner })).replayed, true);
    assert.deepEqual(await getTripSnapshot(app, fixture.trip, owner), legacy);
    await assert.rejects(getTripSnapshot(app, fixture.trip), { status: 401 });
    await assert.rejects(getTripSnapshot(app, fixture.trip, other), { status: 404 });
    await assert.rejects(claimTrip(app, fixture.trip, randomUUID(), { caller: other }), { status: 404 });
    const lostSave = await commitPreview(app, fixture.trip, fixture.save, { previewId: fixture.preview },
      { caller: owner, recovery: "probe" });
    assert.equal(lostSave.replayed, true);
    assert.equal(lostSave.httpStatus, 200);
    assert.deepEqual(await getTripSnapshot(app, fixture.trip, owner), legacy);
  } finally { await app.end(); }
}

await main();
