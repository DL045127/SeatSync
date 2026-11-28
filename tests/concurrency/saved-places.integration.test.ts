import { rename } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Pool } from "pg";
import { __setTransactionCommitFaultHook } from "../../src/db/transaction.ts";
import { createPool } from "../../src/db/pool.ts";
import { deleteSavedPlace, listSavedPlaces, saveAttachedPlace, selectSavedPlace } from "../../src/locations/saved-places.ts";
import { snapshotBodySchema } from "../../src/locations/snapshot.ts";
import { __clearMasterCacheForTests, FIXTURE_KEY_FILE } from "../../src/locations/master-key.ts";
import { __setSelectionDeps, searchLocations } from "../../src/locations/selection-service.ts";
import { __setFaultHook } from "../../src/trips/mutation.ts";
import { addDriver, addRequest, createTrip, getTripSnapshot } from "../../src/trips/service.ts";
import { bootstrapWorkspace } from "../../src/workspaces/service.ts";
import { APP, SETUP, key, resetTestDatabase, tokenFor, useFixtureEnvironment } from "./helpers/address.ts";

let pool: Pool;
let admin: Pool;
let env: ReturnType<typeof useFixtureEnvironment>;

beforeEach(async () => {
  env = useFixtureEnvironment();
  await resetTestDatabase();
  pool = createPool(APP, 3);
  admin = createPool(SETUP, 1);
});
afterEach(async () => {
  await pool.end();
  await admin.end();
  env.dispose();
});

const venueScope = (expectedWorkspaceId: string) => ({ purpose: "venue", expectedWorkspaceId });

async function create(secret: string) {
  const body = {
    name: "Saved places", locationMode: "address", departAt: "2027-03-05T17:30:00-06:00",
    venueSelectionToken: await tokenFor(pool, "Event Hall", "venue"),
  };
  const operation = key();
  const result = await createTrip(pool, operation, body, secret);
  expect(result.httpStatus).toBe(201);
  const id = (result.body as { id: string }).id;
  return { id, result, replay: () => createTrip(pool, operation, body, secret) };
}

test("SC-09/11: only the owner lists, selects and deletes attached places, and the fresh token is trip-scoped", async () => {
  const owner = await bootstrapWorkspace(pool);
  const outsider = await bootstrapWorkspace(pool);
  const first = await create(owner.secret!);
  const second = await create(owner.secret!);
  const foreign = await create(outsider.secret!);
  const firstScope = { purpose: "pickup", tripId: first.id };
  const secondScope = { purpose: "pickup", tripId: second.id };
  expect(await listSavedPlaces(pool, owner.secret, venueScope(owner.id))).toEqual([]);
  await saveAttachedPlace(pool, outsider.secret!, first.result.savedPlace!);
  expect(await listSavedPlaces(pool, outsider.secret, venueScope(outsider.id))).toEqual([]);
  await saveAttachedPlace(pool, owner.secret!, first.result.savedPlace!);
  await saveAttachedPlace(pool, owner.secret!, second.result.savedPlace!);
  expect(await first.replay()).toMatchObject({ replayed: true, body: first.result.body });
  expect((await first.replay()).savedPlace).toBeUndefined();

  const [venue] = await listSavedPlaces(pool, owner.secret, venueScope(owner.id));
  expect(venue).toMatchObject({ label: "GROUPRIDE FIXTURE — Event Hall" });
  expect(await listSavedPlaces(pool, owner.secret, venueScope(owner.id))).toHaveLength(1);
  expect(venue).not.toHaveProperty("lon");
  expect(await listSavedPlaces(pool, undefined, venueScope(owner.id))).toEqual([]);
  const selectedVenue = await selectSavedPlace(pool, owner.secret, venue.id, venueScope(owner.id));
  const created = await createTrip(pool, key(), { name: "Reused venue", locationMode: "address",
    departAt: "2027-03-05T17:30:00-06:00", venueSelectionToken: selectedVenue.token }, owner.secret);
  expect(created.httpStatus).toBe(201);

  const attached = await addRequest(pool, first.id, key(), {
    name: "Owner rider", pickupSelectionToken: await tokenFor(pool, "Pickup Alpha", "pickup", first.id),
  });
  await saveAttachedPlace(pool, owner.secret!, attached.savedPlace!);
  const [place] = await listSavedPlaces(pool, owner.secret, firstScope);
  expect(await listSavedPlaces(pool, outsider.secret, firstScope)).toEqual([]);
  expect(await listSavedPlaces(pool, owner.secret, { ...firstScope, tripId: foreign.id })).toEqual([]);
  await expect(selectSavedPlace(pool, outsider.secret, place.id, firstScope)).rejects.toMatchObject({ code: "NOT_FOUND" });
  await expect(selectSavedPlace(pool, owner.secret, place.id, venueScope(owner.id))).rejects.toMatchObject({ code: "NOT_FOUND" });
  const selected = await selectSavedPlace(pool, owner.secret, place.id, secondScope);
  const wrong = await addRequest(pool, first.id, key(), { name: "Wrong scope", pickupSelectionToken: selected.token });
  expect(wrong.httpStatus).toBe(422);
  expect((await addRequest(pool, second.id, key(), { name: "Correct scope", pickupSelectionToken: selected.token })).httpStatus).toBe(201);

  const inviteId = (await getTripSnapshot(pool, first.id))!.inviteId;
  const guestSearch = await searchLocations(pool, { query: "driver start delta", purpose: "driver_start" }, undefined, undefined, inviteId);
  const guest = await addDriver(pool, inviteId, key(), {
    name: "Guest", seatCapacity: 1, maxDetourMinutes: 10,
    startSelectionToken: guestSearch.body.suggestions.find(item => item.selectable)!.token,
  }, true);
  expect(guest.httpStatus).toBe(201);
  expect(guest.savedPlace).toBeUndefined();
  expect(await listSavedPlaces(pool, owner.secret, { purpose: "pickup", tripId: inviteId })).toEqual([]);

  await expect(deleteSavedPlace(pool, outsider.secret, place.id, firstScope)).rejects.toMatchObject({ code: "NOT_FOUND" });
  await deleteSavedPlace(pool, owner.secret, place.id, firstScope);
  expect(await listSavedPlaces(pool, owner.secret, firstScope)).toEqual([]);
  await expect(selectSavedPlace(pool, owner.secret, place.id, firstScope)).rejects.toMatchObject({ code: "NOT_FOUND" });
});

test("SC-08: a delayed post-commit attachment cannot cross a reset even with a valid replacement owner and trip", async () => {
  const owner = await bootstrapWorkspace(pool);
  const before = await create(owner.secret!);
  const oldScope = venueScope(owner.id);
  await saveAttachedPlace(pool, owner.secret!, before.result.savedPlace!);
  const [venue] = await listSavedPlaces(pool, owner.secret, oldScope);
  await deleteSavedPlace(pool, owner.secret, venue.id, oldScope);
  expect((await admin.query("SELECT count(*)::int AS n FROM saved_place_deletions")).rows).toEqual([{ n: 1 }]);
  await pool.end();
  await resetTestDatabase();
  expect((await admin.query("SELECT count(*)::int AS n FROM saved_place_deletions")).rows).toEqual([{ n: 0 }]);
  pool = createPool(APP, 3);
  const replacement = await bootstrapWorkspace(pool);
  const after = await create(replacement.secret!);
  const current = after.result.savedPlace!;
  await saveAttachedPlace(pool, replacement.secret!, { ...current, generation: before.result.savedPlace!.generation });
  expect(await listSavedPlaces(pool, replacement.secret, venueScope(replacement.id))).toEqual([]);
  await saveAttachedPlace(pool, replacement.secret!, current);
  expect(await listSavedPlaces(pool, replacement.secret, venueScope(replacement.id))).toHaveLength(1);
});

test("SC-13: measure the integrated 500-row saved-place read and verify the eviction cap", async () => {
  const owner = await bootstrapWorkspace(pool);
  const trip = await create(owner.secret!);
  const attachment = trip.result.savedPlace!;
  const snapshot = snapshotBodySchema.strip().parse(attachment.location);
  await admin.query(`
    INSERT INTO saved_places(workspace_id,provider,kind,point_key,snapshot,last_used_at)
    SELECT $1,'fixture','venue',n::text,jsonb_set($2::jsonb,'{label}',to_jsonb('Fictional venue '||n)),
      statement_timestamp() - n * interval '1 minute'
    FROM generate_series(1,500) AS n`, [owner.id, JSON.stringify(snapshot)]);
  await saveAttachedPlace(pool, owner.secret!, attachment);
  expect((await admin.query("SELECT count(*)::int AS n FROM saved_places WHERE workspace_id=$1", [owner.id])).rows).toEqual([{ n: 500 }]);
  const samples = [];
  for (let i = 0; i < 110; i++) {
    const start = performance.now();
    const places = await listSavedPlaces(pool, owner.secret, venueScope(owner.id));
    if (i >= 10) samples.push(performance.now() - start);
    expect(places).toHaveLength(500);
    expect(places[0].label).toBe("GROUPRIDE FIXTURE — Event Hall");
    expect(places[499].label).toBe("Fictional venue 499");
  }
  process.stdout.write(JSON.stringify({ listRows: 500, warmup: 10, samples: 100, p95Ms: samples.sort((a, b) => a - b)[94] }) + "\n");
});

test("a blocked optional write leaves the trip and its same-key receipt available", async () => {
  const owner = await bootstrapWorkspace(pool);
  const created = await create(owner.secret!);
  const lock = await admin.connect();
  try {
    await lock.query("BEGIN");
    await lock.query("LOCK saved_places IN ACCESS EXCLUSIVE MODE");
    await saveAttachedPlace(pool, owner.secret!, created.result.savedPlace!);
    expect(await created.replay()).toMatchObject({ replayed: true, body: created.result.body });
  } finally {
    await lock.query("ROLLBACK");
    lock.release();
  }
  expect(await listSavedPlaces(pool, owner.secret, venueScope(owner.id))).toEqual([]);
  expect(await getTripSnapshot(pool, created.id)).toMatchObject({ id: created.id });
});

test("ISSUE-138: a valid B session cannot use A's expected venue workspace", async () => {
  const first = await bootstrapWorkspace(pool);
  const second = await bootstrapWorkspace(pool);
  const created = await create(second.secret!);
  await saveAttachedPlace(pool, second.secret!, created.result.savedPlace!);
  const [venue] = await listSavedPlaces(pool, second.secret, venueScope(second.id));
  const staleScope = venueScope(first.id);
  await expect(listSavedPlaces(pool, second.secret, staleScope)).rejects.toMatchObject({ code: "WORKSPACE_CHANGED" });
  await expect(selectSavedPlace(pool, second.secret, venue.id, staleScope)).rejects.toMatchObject({ code: "WORKSPACE_CHANGED" });
  await expect(deleteSavedPlace(pool, second.secret, venue.id, staleScope)).rejects.toMatchObject({ code: "WORKSPACE_CHANGED" });
  expect(await listSavedPlaces(pool, second.secret, venueScope(second.id))).toEqual([venue]);
});

test("ISSUE-139: the optional INSERT runs with a lock timeout capped at 50 ms", async () => {
  const owner = await bootstrapWorkspace(pool);
  const created = await create(owner.secret!);
  await admin.query(`
    CREATE FUNCTION test_saved_place_lock_timeout() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      NEW.last_used_at = date_trunc('day', statement_timestamp()) + current_setting('lock_timeout')::interval;
      RETURN NEW;
    END $$;
    CREATE TRIGGER test_saved_place_lock_timeout BEFORE INSERT ON saved_places
      FOR EACH ROW EXECUTE FUNCTION test_saved_place_lock_timeout();
  `);
  try {
    await saveAttachedPlace(pool, owner.secret!, created.result.savedPlace!);
    const { rows } = await admin.query<{ ms: number }>(
      "SELECT (extract(epoch FROM last_used_at - date_trunc('day',last_used_at)) * 1000)::int AS ms FROM saved_places WHERE workspace_id=$1",
      [owner.id],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].ms).toBeGreaterThan(0);
    expect(rows[0].ms).toBeLessThanOrEqual(50);
  } finally {
    await admin.query("DROP TRIGGER test_saved_place_lock_timeout ON saved_places; DROP FUNCTION test_saved_place_lock_timeout()");
  }
});

test("ISSUE-141: selecting a saved venue after key loss emits the existing warning once", async () => {
  const owner = await bootstrapWorkspace(pool);
  const created = await create(owner.secret!);
  await saveAttachedPlace(pool, owner.secret!, created.result.savedPlace!);
  const [venue] = await listSavedPlaces(pool, owner.secret, venueScope(owner.id));
  const oldToken = await tokenFor(pool, "Event Hall", "venue");
  const keyPath = join(env.dir, "test", FIXTURE_KEY_FILE);
  await rename(keyPath, keyPath + ".lost");
  __clearMasterCacheForTests();
  const warn = vi.fn();
  const restore = __setSelectionDeps({ warn });
  try {
    const selected = await selectSavedPlace(pool, owner.secret, venue.id, venueScope(owner.id));
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("earlier selections are no longer valid"));
    const createWith = (token: string) => createTrip(pool, key(), {
      name: "Key replacement", locationMode: "address", departAt: "2027-03-05T17:30:00-06:00", venueSelectionToken: token,
    }, owner.secret);
    expect((await createWith(oldToken)).httpStatus).toBe(422);
    expect((await createWith(selected.token)).httpStatus).toBe(201);
    expect(warn).toHaveBeenCalledTimes(1);
  } finally {
    restore();
  }
});

test("ISSUE-142: deletion fences already committed attachments but a later attachment can save again", async () => {
  const owner = await bootstrapWorkspace(pool);
  const scope = venueScope(owner.id);
  const first = await create(owner.secret!);
  await saveAttachedPlace(pool, owner.secret!, first.result.savedPlace!);
  const [venue] = await listSavedPlaces(pool, owner.secret, scope);
  const pending = await create(owner.secret!);

  await deleteSavedPlace(pool, owner.secret, venue.id, scope);
  expect(await listSavedPlaces(pool, owner.secret, scope)).toEqual([]);
  await saveAttachedPlace(pool, owner.secret!, pending.result.savedPlace!);
  expect(await listSavedPlaces(pool, owner.secret, scope)).toEqual([]);

  const later = await create(owner.secret!);
  await saveAttachedPlace(pool, owner.secret!, later.result.savedPlace!);
  const [restored] = await listSavedPlaces(pool, owner.secret, scope);
  expect(restored).toMatchObject({ label: venue.label });
  expect(restored.id).not.toBe(venue.id);

  await deleteSavedPlace(pool, owner.secret, restored.id, scope);
  await saveAttachedPlace(pool, owner.secret!, later.result.savedPlace!);
  expect(await listSavedPlaces(pool, owner.secret, scope)).toEqual([]);
  expect(await getTripSnapshot(pool, pending.id)).toMatchObject({ venue: { label: venue.label } });
});

test("ISSUE-141: the first saved selection succeeds after key replacement while trips is locked", async () => {
  const owner = await bootstrapWorkspace(pool);
  const scope = venueScope(owner.id);
  const created = await create(owner.secret!);
  await saveAttachedPlace(pool, owner.secret!, created.result.savedPlace!);
  const [venue] = await listSavedPlaces(pool, owner.secret, scope);
  const lock = await admin.connect();
  try {
    await lock.query("BEGIN");
    await lock.query("LOCK trips IN ACCESS EXCLUSIVE MODE");
    expect(await selectSavedPlace(pool, owner.secret, venue.id, scope)).toMatchObject({ label: venue.label });
    const keyPath = join(env.dir, "test", FIXTURE_KEY_FILE);
    await rename(keyPath, keyPath + ".lost");
    __clearMasterCacheForTests();
    expect(await selectSavedPlace(pool, owner.secret, venue.id, scope)).toMatchObject({
      label: venue.label, token: expect.any(String),
    });
    // The lock remains held until after the first post-replacement selection settles.
  } finally {
    await lock.query("ROLLBACK");
    lock.release();
  }
});

test("ISSUE-142: a participant attachment still in progress at deletion can save after commit", async () => {
  const owner = await bootstrapWorkspace(pool);
  const trip = await create(owner.secret!);
  const scope = { purpose: "pickup", tripId: trip.id };
  const token = await tokenFor(pool, "Pickup Alpha", "pickup", trip.id);
  const attach = (name: string) => addRequest(pool, trip.id, key(), { name, pickupSelectionToken: token });
  const first = await attach("First rider");
  await saveAttachedPlace(pool, owner.secret!, first.savedPlace!);
  const [saved] = await listSavedPlaces(pool, owner.secret, scope);

  let ready!: () => void;
  let release!: () => void;
  const reached = new Promise<void>(resolve => { ready = resolve; });
  const gate = new Promise<void>(resolve => { release = resolve; });
  const restore = __setFaultHook(async point => {
    if (point === "before-receipt-insert") {
      ready();
      await gate;
    }
  });
  const pending = attach("Later rider");
  try {
    await Promise.race([
      reached,
      pending.then(() => { throw new Error("Attachment ended before the commit barrier."); }),
    ]);
    await deleteSavedPlace(pool, owner.secret, saved.id, scope);
    expect(await listSavedPlaces(pool, owner.secret, scope)).toEqual([]);
  } finally {
    release();
    restore();
    await pending;
  }
  await saveAttachedPlace(pool, owner.secret!, (await pending).savedPlace!);
  expect(await listSavedPlaces(pool, owner.secret, scope)).toMatchObject([{ label: saved.label }]);
});

test.each(["deletion", "attachment"] as const)(
  "ISSUE-142: same-place commit ordering with %s paused before COMMIT",
  async firstOperation => {
    const owner = await bootstrapWorkspace(pool);
    const trip = await create(owner.secret!);
    const scope = { purpose: "pickup", tripId: trip.id };
    const token = await tokenFor(pool, "Pickup Alpha", "pickup", trip.id);
    const attach = (name: string) => addRequest(pool, trip.id, key(), { name, pickupSelectionToken: token });
    const original = await attach("Original rider");
    await saveAttachedPlace(pool, owner.secret!, original.savedPlace!);
    const [saved] = await listSavedPlaces(pool, owner.secret, scope);
    const remove = () => deleteSavedPlace(pool, owner.secret, saved.id, scope);

    let pause!: (pid: number) => void;
    let release!: () => void;
    const paused = new Promise<number>(resolve => { pause = resolve; });
    const gate = new Promise<void>(resolve => { release = resolve; });
    const hold = async (client: import("pg").PoolClient) => {
      const { rows: [row] } = await client.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
      pause(row.pid);
      await gate;
    };
    const restore = firstOperation === "deletion"
      ? __setTransactionCommitFaultHook(hold)
      : __setFaultHook(async (point, client) => {
        if (point === "before-success-commit") await hold(client);
      });

    let attachment: ReturnType<typeof attach> | undefined;
    let deletion: ReturnType<typeof remove> | undefined;
    try {
      const first = firstOperation === "deletion"
        ? (deletion = remove())
        : (attachment = attach("Second rider"));
      const blocker = await Promise.race([
        paused,
        first.then(() => { throw new Error("Operation ended before the commit barrier."); }),
      ]);
      if (firstOperation === "deletion") attachment = attach("Second rider");
      else deletion = remove();
      await expect.poll(async () => {
        const { rows: [row] } = await admin.query<{ waiting: boolean }>(
          `SELECT EXISTS (
             SELECT 1 FROM pg_locks
             WHERE locktype = 'advisory' AND NOT granted AND $1 = ANY(pg_blocking_pids(pid))
           ) AS waiting`, [blocker],
        );
        return row.waiting;
      }, { timeout: 1500 }).toBe(true);
    } finally {
      release();
      restore();
      await Promise.all([attachment, deletion]);
    }

    expect(await listSavedPlaces(pool, owner.secret, scope)).toEqual([]);
    const attached = await attachment!;
    expect(attached.httpStatus).toBe(201);
    await saveAttachedPlace(pool, owner.secret!, attached.savedPlace!);
    const places = await listSavedPlaces(pool, owner.secret, scope);
    if (firstOperation === "deletion") expect(places).toMatchObject([{ label: saved.label }]);
    else expect(places).toEqual([]);
  },
);
