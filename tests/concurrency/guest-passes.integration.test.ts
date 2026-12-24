import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Pool } from "pg";
import { POST } from "../../src/app/api/invites/[inviteId]/[action]/route.ts";
import { __resetAppPoolForTests, createPool } from "../../src/db/pool.ts";
import { manageGuestPass, purgeGuestPasses } from "../../src/locations/place-passes.ts";
import { searchLocations } from "../../src/locations/selection-service.ts";
import { addRequest, getTripSnapshot } from "../../src/trips/service.ts";
import { APP, SETUP, createAddressTrip, key, resetTestDatabase, useFixtureEnvironment } from "./helpers/address.ts";

let pool: Pool;
let admin: Pool;
let environment: ReturnType<typeof useFixtureEnvironment>;
const secret = "12".repeat(32);
const hash = createHash("sha256").update(secret).digest("hex");
const use = { action: "use", secret };
const forget = { action: "forget", secret };
const passLifetimeMs = 180 * 24 * 60 * 60 * 1000;
const passRow = async () => (await admin.query(
  "SELECT pass_hash, snapshot, last_used_at FROM place_passes WHERE pass_hash=$1", [hash],
)).rows[0];

beforeEach(async () => {
  environment = useFixtureEnvironment();
  await resetTestDatabase();
  pool = createPool(APP, 3);
  admin = createPool(SETUP, 2);
});

afterEach(async () => {
  await __resetAppPoolForTests();
  await pool?.end();
  await admin?.end();
  environment.dispose();
});

async function invite() {
  const tripId = await createAddressTrip(pool);
  return (await getTripSnapshot(pool, tripId))!.inviteId;
}

async function pickup(inviteId: string) {
  const result = await searchLocations(pool, { query: "Pickup Alpha", purpose: "pickup" }, undefined, undefined, inviteId);
  return { name: "Pat", pickupSelectionToken: result.body.suggestions.find(s => s.selectable)!.token };
}

test("SC-12: opt-in, keyed replay, invite-specific reuse and idempotent Forget", async () => {
  const first = await invite();
  const second = await invite();
  const body = await pickup(first);
  expect(await addRequest(pool, first, key(), body, true)).toMatchObject({ httpStatus: 201 });
  expect(await passRow()).toBeUndefined();

  const rejectedKey = key();
  const wrongInvite = { ...body, passHash: hash };
  const failed = await addRequest(pool, second, rejectedKey, wrongInvite, true);
  expect(failed).toMatchObject({ httpStatus: 422, body: { operation: { outcome: "not_applied" } } });
  expect(await addRequest(pool, second, rejectedKey, wrongInvite, true))
    .toMatchObject({ replayed: true, body: failed.body });
  expect(await passRow()).toBeUndefined();

  const operation = key();
  const initial = await addRequest(pool, first, operation, { ...body, passHash: hash }, true);
  expect(initial).toMatchObject({ httpStatus: 201, body: { passSaved: true } });
  const created = await passRow();
  expect(created).toMatchObject({ pass_hash: hash, snapshot: { label: "GROUPRIDE FIXTURE — Pickup Alpha" } });
  expect(initial.body).toMatchObject({ passExpiresAt: created.last_used_at.getTime() + passLifetimeMs });
  await admin.query("UPDATE place_passes SET last_used_at=statement_timestamp()-interval '179 days'");
  const before = await passRow();
  expect(await addRequest(pool, first, operation, { ...body, passHash: hash }, true))
    .toMatchObject({ replayed: true, body: initial.body });
  expect(await passRow()).toEqual(before);
  await expect(addRequest(pool, first, operation, { ...body, passHash: "ab".repeat(32) }, true))
    .rejects.toMatchObject({ status: 404 });
  const receipts = await admin.query("SELECT to_jsonb(mutation_receipts) AS receipt FROM mutation_receipts");
  expect(JSON.stringify(receipts.rows)).not.toContain(secret);

  vi.stubEnv("GROUPRIDE_ADDRESS_PROVIDER", "off");
  try {
    await expect(manageGuestPass(pool, second, use)).rejects.toMatchObject({ code: "ADDRESS_PROVIDER_UNAVAILABLE" });
    expect(await passRow()).toEqual(before);
  } finally {
    vi.unstubAllEnvs();
  }
  const selected = await manageGuestPass(pool, second, use);
  expect(selected.body).toMatchObject({ label: "GROUPRIDE FIXTURE — Pickup Alpha", provider: "fixture", attribution: expect.any(String) });
  const renewedAt = (await passRow()).last_used_at.getTime();
  expect(renewedAt).toBeGreaterThan(before.last_used_at.getTime());
  expect(selected.body).toMatchObject({ expiresAt: renewedAt + passLifetimeMs });
  const selection = { name: "Returning Pat", pickupSelectionToken: (selected.body as { token: string }).token };
  expect(await addRequest(pool, first, key(), selection, true)).toMatchObject({ httpStatus: 422 });
  expect(await addRequest(pool, second, key(), selection, true)).toMatchObject({ httpStatus: 201 });
  expect(await manageGuestPass(pool, second, forget)).toMatchObject({ body: { forgotten: true } });
  expect(await manageGuestPass(pool, key(), forget)).toMatchObject({ body: { forgotten: true } });
  await expect(manageGuestPass(pool, second, use)).rejects.toMatchObject({
    code: "NOT_FOUND", message: "Remembered address is unavailable.",
  });
  expect(await passRow()).toBeUndefined();
});

test("ISSUE-144: a fresh pass for another provider gets 409 and can still be used or forgotten", async () => {
  const first = await invite();
  const second = await invite();
  expect(await addRequest(pool, first, key(), { ...await pickup(first), passHash: hash }, true))
    .toMatchObject({ httpStatus: 201, body: { passSaved: true } });
  await admin.query("UPDATE place_passes SET provider='geoapify' WHERE pass_hash=$1", [hash]);
  const before = await passRow();
  await expect(manageGuestPass(pool, second, use)).rejects.toMatchObject({
    httpStatus: 409, code: "GUEST_PASS_PROVIDER_MISMATCH",
  });
  expect(await passRow()).toEqual(before);
  await admin.query("UPDATE place_passes SET provider='fixture' WHERE pass_hash=$1", [hash]);
  expect(await manageGuestPass(pool, second, use)).toMatchObject({ httpStatus: 200, body: { expiresAt: expect.any(Number) } });
  await admin.query("UPDATE place_passes SET provider='geoapify' WHERE pass_hash=$1", [hash]);
  expect(await manageGuestPass(pool, second, forget)).toMatchObject({ httpStatus: 200 });
  expect(await passRow()).toBeUndefined();
});

test("SC-12: an expired pass cannot refresh and is removed by cleanup", async () => {
  const id = await invite();
  expect(await addRequest(pool, id, key(), { ...await pickup(id), passHash: hash }, true))
    .toMatchObject({ httpStatus: 201, body: { passSaved: true } });
  await admin.query("UPDATE place_passes SET provider='geoapify', last_used_at=statement_timestamp()-interval '180 days'");
  const expired = await passRow();
  for (const command of [use, { ...use, secret: "invalid secret" }, { ...use, secret: "ab".repeat(32) }]) {
    await expect(manageGuestPass(pool, id, command)).rejects.toMatchObject({
      code: "NOT_FOUND", message: "Remembered address is unavailable.",
    });
  }
  expect(await passRow()).toEqual(expired);
  await purgeGuestPasses(pool);
  expect(await passRow()).toBeUndefined();
});

test("SC-12: contention during the optional write leaves a successful replayable registration", async () => {
  const id = await invite();
  const body = { ...await pickup(id), passHash: hash };
  const operation = key();
  const blocker = await admin.connect();
  try {
    await blocker.query("BEGIN");
    await blocker.query("LOCK TABLE place_passes IN ACCESS EXCLUSIVE MODE");
    expect(await addRequest(pool, id, operation, body, true))
      .toMatchObject({ httpStatus: 201, body: { passSaved: false } });
  } finally {
    await blocker.query("ROLLBACK");
    blocker.release();
  }
  expect(await addRequest(pool, id, operation, body, true))
    .toMatchObject({ httpStatus: 201, replayed: true, body: { passSaved: false } });
  expect(await passRow()).toBeUndefined();
});

test("SC-12: pass bodies are absent from Next fetch spans, metrics and request logs", async () => {
  const first = await invite();
  const second = await invite();
  expect(await addRequest(pool, first, key(), { ...await pickup(first), passHash: hash }, true))
    .toMatchObject({ httpStatus: 201, body: { passSaved: true } });
  const require = createRequire(import.meta.url);
  const otel = require("next/dist/compiled/@opentelemetry/api");
  const { createPatchedFetcher } = require("next/dist/server/lib/patch-fetch");
  const { logRequests } = require("next/dist/server/dev/log-requests");
  const spans: { name: string; attributes: Record<string, unknown> }[] = [];
  const tracer = {
    startActiveSpan(name: string, options: { attributes: Record<string, unknown> }, run: (span: object) => unknown) {
      const attributes = { ...options.attributes };
      spans.push({ name, attributes });
      const span = otel.trace.wrapSpanContext(otel.INVALID_SPAN_CONTEXT);
      span.setAttributes = (attrs: object) => Object.assign(attributes, attrs);
      return run(span);
    },
  };
  const path = `/api/invites/${second}/place`;
  const store = { shouldTrackFetchMetrics: true, route: path, fetchMetrics: [] };
  const patched = createPatchedFetcher((input: URL, init: RequestInit) =>
    POST(new Request(input, init), { params: Promise.resolve({ inviteId: second, action: "place" }) }), {
    workAsyncStorage: { getStore: () => store }, workUnitAsyncStorage: { getStore: () => undefined },
  });
  const origin = "http://127.0.0.1:3100";
  const output: string[] = [];
  const errors = vi.spyOn(console, "error").mockImplementation((...args) => { output.push(args.map(String).join(" ")); });
  const warnings = vi.spyOn(console, "warn").mockImplementation((...args) => { output.push(args.map(String).join(" ")); });
  try {
    vi.stubEnv("NEXT_OTEL_VERBOSE", "1");
    vi.stubEnv("NEXT_OTEL_FETCH_DISABLED", "0");
    vi.stubEnv("GROUPRIDE_TRUSTED_ORIGINS", origin);
    expect(otel.trace.setGlobalTracerProvider({ getTracer: () => tracer })).toBe(true);
    for (const [command, status] of [[use, 200], [forget, 200], [use, 404]] as const) {
      const reply = await patched(new URL(origin + path), {
        method: "POST", cache: "no-store", headers: { host: "127.0.0.1:3100", "content-type": "application/json" },
        body: JSON.stringify(command),
      });
      expect(reply.status).toBe(status);
      const body = await reply.text();
      expect(body).not.toContain(secret);
      expect(body).not.toContain(hash);
    }
    const stdout = vi.spyOn(process.stdout, "write").mockImplementation(chunk => { output.push(String(chunk)); return true; });
    try {
      logRequests({ url: path, method: "POST", fetchMetrics: store.fetchMetrics }, { statusCode: 200 },
        { fetches: { fullUrl: true } }, 0n, 1n);
    } finally { stdout.mockRestore(); }
    expect(spans.some(span => span.name.includes(path))).toBe(true);
    expect(store.fetchMetrics).toHaveLength(3);
    expect(output.join("")).toContain(path);
    for (const marker of [secret, hash]) {
      expect(JSON.stringify([spans, store.fetchMetrics, output])).not.toContain(marker);
    }
  } finally {
    errors.mockRestore();
    warnings.mockRestore();
    otel.trace.disable();
    vi.unstubAllEnvs();
  }
});
