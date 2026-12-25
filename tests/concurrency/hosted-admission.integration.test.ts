import { randomBytes, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { afterAll, beforeAll, expect, test } from "vitest";
import { runMutation } from "../../src/app/api/http.ts";
import type { OrganizerCaller } from "../../src/auth/authorization.ts";
import type { EnabledAuthConfig } from "../../src/auth/config.ts";
import { requestCode, verifyCode } from "../../src/auth/service.ts";
import { PreviewDeadline } from "../../src/db/deadline.ts";
import { appRole, assertLocalTarget, setupRole, testDatabase } from "../../src/db/local-target.ts";
import { createPool } from "../../src/db/pool.ts";
import { runSetup } from "../../src/db/setup.ts";
import { withTransaction } from "../../src/db/transaction.ts";
import { admitTraffic, TrafficLimited } from "../../src/deployment/admission.ts";
import { admitMatchingTraffic, publishPreview } from "../../src/trips/preview.ts";
import { addDriver, addRequest, createTrip } from "../../src/trips/service.ts";

if (existsSync(".env")) loadEnvFile();
const appUrl = process.env.TEST_DATABASE_URL!;
const setupUrl = process.env.TEST_SETUP_DATABASE_URL!;
assertLocalTarget(appUrl, testDatabase, appRole);
assertLocalTarget(setupUrl, testDatabase, setupRole);
const pool = createPool(appUrl);
const setup = createPool(setupUrl);
const ingress = { source: "192.0.2.10", key: randomBytes(32) };
const config: EnabledAuthConfig = { mode: "fixture", origin: "http://127.0.0.1:3100", secure: false, cookieName: "fixture",
  otpVersion: "1", rateVersion: "1", otpKey: randomBytes(32), rateKey: randomBytes(32) };
const draft = { name: "Fictional pilot", destinationLabel: "Union", departAt: "2099-01-01T12:00:00Z" };

let owner: OrganizerCaller;
let stranger: OrganizerCaller;
let tripId: string;
let inviteId: string;

async function signIn(email: string): Promise<OrganizerCaller> {
  let code = "";
  const issued = await requestCode(pool, config, async message => { code = message.code; }, undefined, { email, expectedInstance: null });
  expect(issued.status).toBe(202);
  const verified = await verifyCode(pool, config, undefined, { email, code, expectedInstance: null,
    challengeId: (issued.body as { challengeId: string }).challengeId, attemptId: randomUUID() });
  expect(verified.status).toBe(200);
  const body = verified.body as { user: { id: string }; instance: string };
  return { scope: "organizer", token: verified.cookie!.token, organizerId: body.user.id, instance: body.instance };
}

beforeAll(async () => {
  await runSetup(setupUrl, testDatabase, "reset");
  owner = await signIn("pilot-owner@example.test");
  stranger = await signIn("pilot-stranger@example.test");
  const created = await createTrip(pool, randomUUID(), draft, { caller: owner });
  tripId = (created.body as { id: string }).id;
  inviteId = (await setup.query<{ invite_id: string }>("SELECT invite_id FROM trips WHERE id=$1", [tripId])).rows[0].invite_id;
});
afterAll(async () => { await pool.end(); await setup.end(); });

test("owned creation admits only one contender at its cap and exact receipts bypass throttling", async () => {
  // Creation uses an hourly window. Set up the cap in one transaction and check
  // that simultaneous, distinct keys compete for the last available admission.
  for (let count = 0; count < 9; count++) await withTransaction(pool, "write", client => admitTraffic(client, "create", ingress, owner.organizerId));
  const keys = [randomUUID(), randomUUID()];
  const responses = await Promise.all(keys.map(key => runMutation(key, () => createTrip(pool, key, draft, { caller: owner, ingress }))));
  expect(responses.map(response => response.status).sort()).toEqual([201, 429]);
  const denied = responses.findIndex(response => response.status === 429);
  const deniedResponse = responses[denied];
  expect(Number(deniedResponse.headers.get("retry-after"))).toBeGreaterThan(0);
  const body = await deniedResponse.json();
  expect(body.error.code).toBe("TRAFFIC_LIMIT");
  expect(body).not.toHaveProperty("operation");
  expect((await setup.query("SELECT 1 FROM mutation_receipts WHERE request_key=$1", [keys[denied]])).rowCount).toBe(0);
  expect(await createTrip(pool, keys[1 - denied], draft, { caller: owner, ingress: { ...ingress, source: undefined } }))
    .toMatchObject({ httpStatus: 201, replayed: true });
  await setup.query("UPDATE hosted_admission_windows SET expires_at = now() - interval '1 second'");
  expect(await createTrip(pool, keys[denied], draft, { caller: owner, ingress })).toMatchObject({ httpStatus: 201, replayed: false });
});

test("guest driver and passenger admission share a source quota and preserve the original receipt", async () => {
  const driver = { name: "Fictional driver", zoneId: "east", seatCapacity: 1 };
  const passenger = { name: "Fictional passenger", zoneId: "east" };
  const driverKey = randomUUID();
  const passengerKey = randomUUID();
  await addDriver(pool, inviteId, driverKey, driver, true, { ingress });
  await withTransaction(pool, "write", async client => {
    await client.query("DELETE FROM hosted_admission_windows");
    for (let count = 0; count < 20; count++) await admitTraffic(client, "register", ingress, tripId);
  });
  expect(await addDriver(pool, inviteId, driverKey, driver, true, { ingress })).toMatchObject({ httpStatus: 201, replayed: true });
  await expect(addRequest(pool, inviteId, passengerKey, passenger, true, { ingress })).rejects.toBeInstanceOf(TrafficLimited);
  expect(await addRequest(pool, inviteId, passengerKey, passenger, true, { ingress: { ...ingress, source: "192.0.2.11" } }))
    .toMatchObject({ httpStatus: 201, replayed: false });
});

test("matching authorization precedes debits and owner admission is shared across source addresses", async () => {
  await expect(admitMatchingTraffic(pool, tripId, stranger, ingress, new PreviewDeadline())).rejects.toMatchObject({ code: "NOT_FOUND" });
  await admitMatchingTraffic(pool, tripId, owner, ingress, new PreviewDeadline());
  expect((await publishPreview(pool, tripId, undefined, owner)).httpStatus).toBe(200);
  await withTransaction(pool, "write", async client => {
    await client.query("DELETE FROM hosted_admission_windows");
    for (let count = 0; count < 30; count++) await admitTraffic(client, "match", ingress, owner.organizerId);
  });
  await expect(admitMatchingTraffic(pool, tripId, owner, { ...ingress, source: "192.0.2.12" }, new PreviewDeadline()))
    .rejects.toBeInstanceOf(TrafficLimited);
});
