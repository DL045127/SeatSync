import { randomBytes, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { afterAll, beforeAll, expect, test } from "vitest";
import { appRole, assertLocalTarget, testDatabase } from "../../src/db/local-target.ts";
import { createPool } from "../../src/db/pool.ts";
import { runSetup } from "../../src/db/setup.ts";
import { requestCode, signOut, verifyCode } from "../../src/auth/service.ts";
import type { OrganizerCaller } from "../../src/auth/authorization.ts";
import type { EnabledAuthConfig } from "../../src/auth/config.ts";
import { addDriver, addRequest, claimTrip, clearPlan, createTrip, deleteTrip, editDriver, editRequest, editTripDetails, extendTripExpiry, getTripInvitation, getTripSnapshot, leaveTrip, listOrganizerTrips } from "../../src/trips/service.ts";
import { __setPublishBarrier, publishPlanEdit, publishPlanParticipantChange, publishPreview, publishSavedPlanPreview } from "../../src/trips/preview.ts";
import { commitPreview } from "../../src/trips/commit.ts";
import { searchLocations } from "../../src/locations/selection-service.ts";
import { __setFaultHook } from "../../src/trips/mutation.ts";
import { purgeExpiredTrips } from "../../src/trips/expiry.ts";

if (existsSync(".env")) loadEnvFile();
const appUrl=process.env.TEST_DATABASE_URL!;
const setupUrl=process.env.TEST_SETUP_DATABASE_URL!;
assertLocalTarget(appUrl,testDatabase,appRole);
const app=createPool(appUrl);
const setup=createPool(setupUrl);
const config:EnabledAuthConfig={mode:"fixture",origin:"http://127.0.0.1:3100",secure:false,cookieName:"fixture",
  otpVersion:"1",rateVersion:"1",otpKey:randomBytes(32),rateKey:randomBytes(32)};
let legacyId:string;
async function signIn(email:string):Promise<OrganizerCaller>{
  let code="";
  const issued=await requestCode(app,config,async message=>{code=message.code;},undefined,{email,expectedInstance:null});
  expect(issued.status).toBe(202);
  const verified=await verifyCode(app,config,undefined,{email,expectedInstance:null,code,attemptId:randomUUID(),
    challengeId:(issued.body as {challengeId:string}).challengeId});
  expect(verified.status).toBe(200);
  const data=verified.body as {instance:string;user:{id:string}};
  return {scope:"organizer",token:verified.cookie!.token,instance:data.instance,organizerId:data.user.id};
}
beforeAll(async()=>{legacyId=(await runSetup(setupUrl,testDatabase,"reset"))!;});
afterAll(async()=>{await app.end();await setup.end();});

test("AUTH-06/08/09/10/17/19: scoped receipts, immutable claim, guest recovery and publication authorization",async()=>{
  const a=await signIn("owner-a@example.test");
  const b=await signIn("owner-b@example.test");
  const trip={name:"Owned fixture",destinationLabel:"Union",departAt:"2028-01-01T12:00:00Z"};
  const key=randomUUID();
  await expect(createTrip(app,key,trip)).rejects.toMatchObject({status:401});
  const unowned=await app.query("SELECT count(*)::int AS count FROM mutation_receipts WHERE request_key=$1",[key]);
  expect(unowned.rows[0].count).toBe(0);
  await expect(app.query("INSERT INTO trips(name,destination_label,depart_at) VALUES ('Fixture','Union',now())")).rejects.toMatchObject({code:"23514"});
  const drop=__setFaultHook(async point=>{if(point==="after-success-commit") throw new Error("lost acknowledgement");});
  try {await expect(createTrip(app,key,trip,{caller:a})).rejects.toMatchObject({name:"OutcomeUnknown"});}
  finally {drop();}
  await expect(createTrip(app,key,trip,{caller:b})).rejects.toMatchObject({status:404});
  const receipt=await createTrip(app,key,trip,{caller:a});
  expect(receipt.replayed).toBe(true);
  const ownedId=(receipt.body as {id:string}).id;
  expect((await listOrganizerTrips(app,a,null,null)).trips.map(row=>row.id)).toEqual([ownedId]);
  expect((await listOrganizerTrips(app,b,null,null)).trips).toEqual([]);
  await expect(getTripSnapshot(app,ownedId,b)).rejects.toMatchObject({status:404});
  await expect(getTripSnapshot(app,ownedId)).rejects.toMatchObject({status:401});
  await expect(publishPreview(app,ownedId,undefined,b)).rejects.toMatchObject({status:404});

  const bAccess={caller:b};
  const rowsBefore=(await app.query("SELECT count(*)::int AS count FROM mutation_receipts")).rows[0].count;
  const denied=[
    addRequest(app,ownedId,randomUUID(),{name:"Denied",zoneId:"east"},false,bAccess),
    editDriver(app,ownedId,randomUUID(),randomUUID(),{baseVersion:0,seatCapacity:1},bAccess),
    editRequest(app,ownedId,randomUUID(),randomUUID(),{baseVersion:0,active:false},bAccess),
    editTripDetails(app,ownedId,randomUUID(),{baseDetailsVersion:0,name:"Denied",departAt:trip.departAt},bAccess),
    extendTripExpiry(app,ownedId,randomUUID(),bAccess),
    commitPreview(app,ownedId,randomUUID(),{previewId:randomUUID()},bAccess),
    clearPlan(app,ownedId,randomUUID(),{baseVersion:0},bAccess),
    publishPlanEdit(app,ownedId,{baseVersion:0,previewId:randomUUID(),passengerId:randomUUID(),driverId:null},undefined,b),
    publishPlanParticipantChange(app,ownedId,{baseVersion:0,exclusions:{driverIds:[],passengerIds:[]}},undefined,b),
    publishSavedPlanPreview(app,ownedId,{baseVersion:0},undefined,b),
    searchLocations(app,{query:"Union",purpose:"pickup",tripId:ownedId},undefined,undefined,undefined,b),
  ];
  for(const result of await Promise.allSettled(denied)) {
    expect(result).toMatchObject({status:"rejected",reason:{status:404}});
  }
  expect((await app.query("SELECT count(*)::int AS count FROM mutation_receipts")).rows[0].count).toBe(rowsBefore);
  const rejectedKey=randomUUID();
  await expect(addDriver(app,ownedId,rejectedKey,{name:"Denied",zoneId:"east",seatCapacity:2},false,{caller:b}))
    .rejects.toMatchObject({status:404});
  expect((await app.query("SELECT request_key FROM mutation_receipts WHERE request_key=$1",[rejectedKey])).rows).toEqual([]);
  expect((await addDriver(app,ownedId,rejectedKey,{name:"Allowed",zoneId:"east",seatCapacity:2},false,{caller:a})).httpStatus).toBe(201);

  const legacy=(await getTripSnapshot(app,legacyId))!;
  const driver={name:"Fixture Driver",zoneId:"east",seatCapacity:2};
  const driverKey=randomUUID();
  const original=await addDriver(app,legacyId,driverKey,driver);
  const claimKey=randomUUID();
  const claimBKey=randomUUID();
  const claims=await Promise.allSettled([
    claimTrip(app,legacyId,claimKey,{caller:a}),
    claimTrip(app,legacyId,claimBKey,{caller:b}),
  ]);
  expect(claims.filter(result=>result.status==="fulfilled")).toHaveLength(1);
  const won=claims[0].status==="fulfilled";
  const winner=won?a:b, loser=won?b:a;
  const winningKey=won?claimKey:claimBKey, losingKey=won?claimBKey:claimKey;
  expect((await claimTrip(app,legacyId,winningKey,{caller:winner})).replayed).toBe(true);
  expect((await app.query("SELECT request_key FROM mutation_receipts WHERE request_key=$1",[losingKey])).rows).toEqual([]);
  await expect(getTripSnapshot(app,legacyId,loser)).rejects.toMatchObject({status:404});
  await expect(app.query("UPDATE trips SET organizer_id=$2 WHERE id=$1",[legacyId,loser.organizerId])).rejects.toMatchObject({code:"23514"});
  const claimed=(await getTripSnapshot(app,legacyId,winner))!;
  expect(claimed.inviteId).toBe(legacy.inviteId);
  expect(claimed.version).toBe(legacy.version+1);
  await expect(addDriver(app,legacyId,driverKey,driver)).rejects.toMatchObject({status:401});
  expect((await addDriver(app,legacyId,driverKey,driver,false,{caller:winner,recovery:"probe"})).body).toEqual(original.body);
  const pending=randomUUID();
  await expect(addDriver(app,legacyId,pending,driver,false,{caller:winner,recovery:"probe"})).rejects.toMatchObject({code:"NO_RECEIPT"});
  expect((await addDriver(app,legacyId,pending,driver,false,{caller:winner,recovery:"adopt"})).httpStatus).toBe(201);

  const guestKey=randomUUID();
  const guest=(await addDriver(app,legacy.inviteId,guestKey,driver,true)).body as {leaveToken:string};
  const leaveKey=randomUUID();
  await leaveTrip(app,legacy.inviteId,leaveKey,{role:"driver",token:guest.leaveToken});
  await setup.query("UPDATE trips SET expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",[legacyId]);
  expect(await purgeExpiredTrips(app)).toBe(1);
  expect((await addDriver(app,legacy.inviteId,guestKey,driver,true)).httpStatus).toBe(410);
  expect((await leaveTrip(app,legacy.inviteId,leaveKey,{role:"driver",token:guest.leaveToken})).httpStatus).toBe(410);
  expect((await addDriver(app,legacyId,driverKey,driver,false,{caller:winner,recovery:"probe"})).httpStatus).toBe(410);
  await expect(addDriver(app,legacyId,driverKey,driver,false,{caller:loser,recovery:"probe"})).rejects.toMatchObject({status:404});

  const legacyPreviewTrip=(await setup.query<{id:string}>(
    "INSERT INTO trips(name,destination_label,depart_at) VALUES ('Legacy preview fixture','Union',now()) RETURNING id")).rows[0].id;
  let started!:()=>void, release!:()=>void;
  const startBarrier=new Promise<void>(resolve=>{started=resolve;});
  const releaseBarrier=new Promise<void>(resolve=>{release=resolve;});
  const finishLegacy=__setPublishBarrier(async()=>{started();await releaseBarrier;});
  const legacyPreview=publishPreview(app,legacyPreviewTrip).catch((error:unknown)=>error);
  try {
    await Promise.race([startBarrier,legacyPreview.then(()=>{throw new Error("Legacy preview never reached its publish barrier.");})]);
    await claimTrip(app,legacyPreviewTrip,randomUUID(),{caller:winner});
  } finally {release();finishLegacy();}
  expect(await legacyPreview).toMatchObject({status:401});
  expect((await app.query("SELECT id FROM match_previews WHERE trip_id=$1",[legacyPreviewTrip])).rows).toEqual([]);

  let pause!:()=>void, resume!:()=>void;
  const computed=new Promise<void>(resolve=>{pause=resolve;});
  const blocked=new Promise<void>(resolve=>{resume=resolve;});
  const clear=__setPublishBarrier(async()=>{pause();await blocked;});
  const preview=publishPreview(app,ownedId,undefined,a).catch((error:unknown)=>error);
  try {
    await Promise.race([computed,preview.then(()=>{throw new Error("Owned preview never reached its publish barrier.");})]);
    await signOut(app,a.token,a.instance,false);
  } finally {resume();clear();}
  expect(await preview).toMatchObject({status:401});
  expect((await app.query("SELECT id FROM match_previews WHERE trip_id=$1",[ownedId])).rows).toEqual([]);
});

test("ISSUE-195: My Trips keyset pagination orders tied departures and excludes expired and foreign trips", async () => {
  const owner = await signIn("pagination-owner@example.test");
  const other = await signIn("pagination-other@example.test");
  const departure = "2090-01-01T12:00:00Z";
  const tied = Array.from({ length: 28 }, () => randomUUID()).sort();
  const earlier = randomUUID(), later = randomUUID(), expired = randomUUID();
  await setup.query(`INSERT INTO trips(id, name, destination_label, depart_at, organizer_id)
    SELECT id, 'Tied fixture', 'Union', $2, $3 FROM unnest($1::uuid[]) AS id`, [tied, departure, owner.organizerId]);
  await setup.query(`INSERT INTO trips(id,name,destination_label,depart_at,expires_at,organizer_id) VALUES
    ($1,'Early fixture','Union','2089-12-31T12:00:00Z',NULL,$5),
    ($2,'Late fixture','Union','2090-01-02T12:00:00Z',NULL,$5),
    ($3,'Expired fixture','Union',$7,clock_timestamp()-interval '1 second',$5),
    ($4,'Other owner fixture','Union',$7,NULL,$6)`,
  [earlier, later, expired, randomUUID(), owner.organizerId, other.organizerId, departure]);
  try {
    const ordered = [earlier, ...tied, later];
    const first = await listOrganizerTrips(app, owner, null, null);
    expect(first.trips.map(trip => trip.id)).toEqual(ordered.slice(0,25));
    expect(first.nextCursor).toBeTruthy();
    const second = await listOrganizerTrips(app, owner, first.nextCursor, "3");
    expect(second.trips.map(trip => trip.id)).toEqual(ordered.slice(25,28));
    expect(second.nextCursor).toBeTruthy();
    const third = await listOrganizerTrips(app, owner, second.nextCursor, "3");
    expect(third.trips.map(trip => trip.id)).toEqual(ordered.slice(28));
    expect(third.nextCursor).toBeNull();
  } finally { await setup.query("DELETE FROM trips WHERE id=$1",[expired]); }
});

test("ISSUE-195: lost claim and Save acknowledgements replay only for the owner after reauthentication", async () => {
  const email = "receipt-relogin@example.test";
  const original = await signIn(email);
  const other = await signIn("receipt-relogin-other@example.test");
  const id = (await setup.query<{ id: string }>(
    "INSERT INTO trips(name,destination_label,depart_at) VALUES ('Re-login fixture','Union',now()) RETURNING id",
  )).rows[0].id;
  await addDriver(app,id,randomUUID(),{ name:"Fixture driver",zoneId:"east",seatCapacity:1 });
  await addRequest(app,id,randomUUID(),{ name:"Fixture passenger",zoneId:"north" });
  const claimKey = randomUUID(), saveKey = randomUUID();
  const lose = () => __setFaultHook(async point => { if (point === "after-success-commit") throw new Error("lost acknowledgement"); });
  const claimDrop = lose();
  try { await expect(claimTrip(app,id,claimKey,{caller:original})).rejects.toMatchObject({name:"OutcomeUnknown"}); }
  finally { claimDrop(); }
  const preview = await publishPreview(app,id,undefined,original);
  const save = { previewId: (preview.body as { previewId: string }).previewId };
  expect(save.previewId).toBeTruthy();
  const saveDrop = lose();
  try { await expect(commitPreview(app,id,saveKey,save,{caller:original})).rejects.toMatchObject({name:"OutcomeUnknown"}); }
  finally { saveDrop(); }
  const before = (await getTripSnapshot(app,id,original))!;
  expect(before.status).toBe("assigned");
  expect(before.assignments).toHaveLength(1);
  await signOut(app,original.token,original.instance,false);
  await expect(claimTrip(app,id,claimKey,{caller:original})).rejects.toMatchObject({status:401});
  await expect(commitPreview(app,id,saveKey,save,{caller:other})).rejects.toMatchObject({status:404});
  await expect(claimTrip(app,id,claimKey,{caller:other})).rejects.toMatchObject({status:404});
  await setup.query("UPDATE organizer_auth_attempts SET occurred_at=occurred_at-interval '61 seconds' WHERE kind='issue'");
  const restored = await signIn(email);
  expect(restored.instance).not.toBe(original.instance);
  expect(restored.organizerId).toBe(original.organizerId);
  expect(await claimTrip(app,id,claimKey,{caller:restored})).toMatchObject({
    replayed:true, body:{ id,operation:{key:claimKey,outcome:"applied"} },
  });
  expect(await commitPreview(app,id,saveKey,save,{caller:restored})).toMatchObject({
    replayed:true, body:{ operation:{key:saveKey,outcome:"applied"} },
  });
  expect(await getTripSnapshot(app,id,restored)).toEqual(before);
});

test.each(["claim", "replay"] as const)("ISSUE-195: %s holds the trip lock first", async first => {
  const caller = await signIn(`race-${first}@example.test`);
  const id = (await setup.query<{id:string}>(
    "INSERT INTO trips(name,destination_label,depart_at) VALUES ('Claim race fixture','Union',now()) RETURNING id",
  )).rows[0].id;
  const replayKey = randomUUID();
  const driver = {name:"Racing driver",zoneId:"east",seatCapacity:1};
  const original = await addDriver(app,id,replayKey,driver);
  const claimKey = randomUUID();
  const contender = createPool(appUrl,1);
  const pid = (await contender.query<{pid:number}>("SELECT pg_backend_pid() AS pid")).rows[0].pid;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let holder: number | undefined;
  const stop = __setFaultHook(async (point, client) => {
    if (point !== (first === "claim" ? "before-success-commit" : "before-replay-commit") || holder) return;
    holder = (await client.query<{pid:number}>("SELECT pg_backend_pid() AS pid")).rows[0].pid;
    await gate;
  });
  const claim = (pool: typeof app) => claimTrip(pool,id,claimKey,{caller});
  const replay = (pool: typeof app) => addDriver(pool,id,replayKey,driver);
  const firstResult = (first === "claim" ? claim(app) : replay(app)).catch((error: unknown) => error);
  let secondResult: Promise<unknown> | undefined;
  try {
    await expect.poll(() => holder,{timeout:3000}).toBeTypeOf("number");
    secondResult = (first === "claim" ? replay(contender) : claim(contender)).catch((error: unknown) => error);
    await expect.poll(async () => (await setup.query<{waiting:boolean}>(
      "SELECT $2 = ANY(pg_blocking_pids($1)) AS waiting",[pid,holder],
    )).rows[0].waiting,{timeout:3000}).toBe(true);
    release();
    if (first === "claim") {
      expect(await firstResult).toMatchObject({httpStatus:200});
      expect(await secondResult).toMatchObject({status:401});
    } else {
      expect(await firstResult).toMatchObject({httpStatus:201,replayed:true,body:original.body});
      expect(await secondResult).toMatchObject({httpStatus:200});
    }
    expect(await addDriver(app,id,replayKey,driver,false,{caller,recovery:"probe"})).toMatchObject({
      replayed:true, body:original.body,
    });
    expect((await getTripSnapshot(app,id,caller))?.drivers).toHaveLength(1);
  } finally {
    release();
    await Promise.allSettled([firstResult,secondResult]);
    stop();
    await contender.end();
  }
});

test("AUTH-18: migration preserves provable old receipts and strips ambiguous payloads",async()=>{
  const { readFile }=await import("node:fs/promises");
  const { requestFingerprint }=await import("../../src/contracts/index.ts");
  const sql=await Promise.all(["016_trip_ownership.sql","017_validate_historical_receipts.sql"].map(
    name=>readFile(new URL("../../db/migrations/"+name,import.meta.url),"utf8"),
  ));
  const missingTrip=randomUUID();
  const originalDriver={name:"Pre-upgrade driver",zoneId:"east",seatCapacity:2};
  const fingerprint=requestFingerprint("POST",`/api/trips/${missingTrip}/drivers`,originalDriver);
  let recoverKey:string|undefined;
  const client=await setup.connect();
  try {
    await client.query("BEGIN");
    // Isolate the pre-016 schema in a transaction. The public purge function
    // replacement rolls back, and no live test dataset receipt is touched.
    await client.query(`CREATE SCHEMA auth_upgrade_fixture;
      SET LOCAL search_path=auth_upgrade_fixture,public;
      CREATE TABLE trips(id uuid PRIMARY KEY, depart_at timestamptz NOT NULL, expires_at timestamptz);
      CREATE TABLE drivers(id uuid PRIMARY KEY, trip_id uuid, guest_leave_hash text);
      CREATE TABLE ride_requests(id uuid PRIMARY KEY, trip_id uuid, guest_leave_hash text);
      CREATE TABLE match_previews(id uuid PRIMARY KEY, trip_id uuid);
      CREATE TABLE mutation_receipts(request_key uuid PRIMARY KEY, request_fingerprint text,
        outcome text, http_status int, response_json jsonb, trip_id uuid);`);
    const trip=randomUUID(), driver=randomUUID(), preview=randomUUID(), expired=randomUUID(), other=randomUUID();
    await client.query("INSERT INTO trips VALUES ($1,now(),NULL),($2,now(),now()-interval '1 second'),($3,now(),NULL)",[trip,expired,other]);
    await client.query("INSERT INTO drivers VALUES ($1,$2,NULL)",[driver,trip]);
    await client.query("INSERT INTO ride_requests VALUES ($1,$2,NULL)",[expired,trip]);
    await client.query("INSERT INTO match_previews VALUES ($1,$2)",[preview,trip]);
    async function historical(status:number, payload:object|null, association:string|null, fingerprint:string) {
      const key=randomUUID();
      const outcome=status<400?"applied":"not_applied";
      const body=payload===null ? null : {...payload,operation:{key,outcome}};
      await client.query("INSERT INTO mutation_receipts VALUES ($1,$2,$3,$4,$5,$6)",
        [key,fingerprint,outcome,status,JSON.stringify(body),association]);
      return key;
    }
    const create=await historical(201,{id:trip,mutationVersion:0},null,"create");
    const register=await historical(201,{id:driver,mutationVersion:1},null,"register");
    const commit=await historical(200,{previewId:preview,mutationVersion:2,matchedCount:1,totalCost:7},null,
      requestFingerprint("POST",`/api/trips/${trip}/match/commit`,{previewId:preview}));
    const ambiguous=await historical(201,{id:expired,mutationVersion:1},null,"ambiguous");
    const missing=await historical(422,{error:{message:"redact me"}},null,"missing");
    const purged=await historical(201,null,null,fingerprint);
    const expiredKey=await historical(201,{id:expired,mutationVersion:0},expired,"expired");
    const extra=await historical(201,{id:driver,mutationVersion:1,extra:"private"},trip,"extra");
    const nested=await historical(422,{error:{code:"INVALID_INPUT",message:"Bad",private:"private"}},trip,"nested");
    const wrongAssociation=await historical(201,{id:driver,mutationVersion:1},other,"wrong-association");
    const wrongCommit=await historical(200,{previewId:preview,mutationVersion:2,matchedCount:1,totalCost:7},other,
      requestFingerprint("POST",`/api/trips/${other}/match/commit`,{previewId:preview}));
    const wrongVersion=await historical(200,{mutationVersion:"2"},trip,"wrong-version");
    const validAssociated=await historical(200,{mutationVersion:2},trip,"valid-associated");
    for(const migration of sql) await client.query(migration);
    const rows=(await client.query("SELECT * FROM mutation_receipts")).rows;
    expect(rows).toHaveLength(13);
    const byKey=new Map(rows.map(row=>[row.request_key,row]));
    for(const key of [create,register,commit,validAssociated]) expect(byKey.get(key)).toMatchObject({trip_id:trip,payload_state:"live"});
    for(const key of [ambiguous,missing,extra,nested,wrongAssociation,wrongCommit,wrongVersion]) expect(byKey.get(key)).toMatchObject({trip_id:null,payload_state:"redacted",response_json:null});
    for(const key of [expiredKey,purged]) expect(byKey.get(key)).toMatchObject({payload_state:"expired",response_json:null});
    expect(byKey.get(ambiguous).request_fingerprint).toBe("ambiguous");
    expect(byKey.get(missing)).toMatchObject({outcome:"not_applied",http_status:422});
    const historicalRow=byKey.get(purged);
    expect(historicalRow).toMatchObject({trip_id:null,organizer_id:null,payload_state:"expired",auth_scope:"historical"});
    recoverKey=historicalRow.request_key;
  } finally {await client.query("ROLLBACK");client.release();}

  // Replay the migrated tombstone through the actual HTTP handler with the
  // original organizer capability, key and canonical normalized submission.
  await setup.query(`INSERT INTO mutation_receipts(request_key,request_fingerprint,outcome,http_status,response_json,payload_state)
    VALUES ($1,$2,'applied',201,'null'::jsonb,'expired')`,[recoverKey,fingerprint]);
  const { POST }=await import("../../src/app/api/trips/[tripId]/drivers/route.ts");
  const { __resetAppPoolForTests }=await import("../../src/db/pool.ts");
  const previousEnv={DATABASE_URL:process.env.DATABASE_URL,GROUPRIDE_USE_TEST_DATABASE:process.env.GROUPRIDE_USE_TEST_DATABASE,
    GROUPRIDE_EMAIL_MODE:process.env.GROUPRIDE_EMAIL_MODE,GROUPRIDE_AUTH_ORIGIN:process.env.GROUPRIDE_AUTH_ORIGIN};
  Object.assign(process.env,{DATABASE_URL:appUrl,GROUPRIDE_USE_TEST_DATABASE:"1",
    GROUPRIDE_EMAIL_MODE:"off",GROUPRIDE_AUTH_ORIGIN:"http://127.0.0.1"});
  async function retry(body:object,tripId=missingTrip) {
    return POST(new Request(`http://127.0.0.1/api/trips/${tripId}/drivers`,{method:"POST",
      headers:{host:"127.0.0.1",origin:"http://127.0.0.1","content-type":"application/json",
        "x-groupride-protocol":"2","x-groupride-scope":"legacy","idempotency-key":recoverKey!},
      body:JSON.stringify(body),
    }),{params:Promise.resolve({tripId})});
  }
  try {
    const recovered=await retry(originalDriver);
    expect(recovered.status).toBe(410);
    expect(recovered.headers.get("idempotency-replayed")).toBe("true");
    expect(await recovered.json()).toEqual({
      error:{code:"TRIP_EXPIRED",message:"This trip has expired.",requestId:expect.any(String)},
      operation:{key:recoverKey,outcome:"expired"},
    });
    for(const mismatch of [await retry({...originalDriver,name:"Different"}),await retry(originalDriver,randomUUID())]) {
      expect(mismatch.status).toBe(404);
      expect(await mismatch.json()).not.toHaveProperty("operation");
    }
  } finally {
    await __resetAppPoolForTests();
    for(const [key,value] of Object.entries(previousEnv)) {
      if(value===undefined) delete process.env[key]; else process.env[key]=value;
    }
  }

});

test("AUTH-18: purge serializes with a waiting replay and an in-flight keyed write",async()=>{
  const caller=await signIn("expiry-race@example.test");
  const body={name:"Expiry race",destinationLabel:"Union",departAt:"2028-01-01T12:00:00Z"};
  const key=randomUUID();
  const first=await createTrip(app,key,body,{caller});
  const tripId=(first.body as {id:string}).id;
  const admin=await setup.connect();
  async function waitForBlockedApp() {
    for (let n=0;n<100;n++) {
      await admin.query("SELECT pg_stat_clear_snapshot()");
      const state=await admin.query<{blocked:boolean}>(`SELECT EXISTS(
        SELECT 1 FROM pg_stat_activity WHERE usename='groupride_app'
          AND pg_backend_pid() = ANY(pg_blocking_pids(pid))
      ) AS blocked`);
      if(state.rows[0].blocked) return;
      await new Promise(resolve=>setTimeout(resolve,10));
    }
    throw new Error("Replay did not wait on the held trip lock.");
  }
  let replay:ReturnType<typeof createTrip>|undefined;
  try {
    await admin.query("UPDATE trips SET expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",[tripId]);
    await admin.query("BEGIN");
    expect((await admin.query("SELECT purge_expired_trips() AS removed")).rows[0].removed).toBe(1);
    replay=createTrip(app,key,body,{caller});
    // The replayer reads pre-purge receipt metadata, waits on the deleted trip,
    // then must re-read the receipt after the purge commits.
    void replay.catch(()=>{});
    await waitForBlockedApp();
    await admin.query("COMMIT");
    expect(await replay).toMatchObject({httpStatus:410,body:{operation:{key,outcome:"expired"}}});
    expect((await app.query("SELECT response_json FROM mutation_receipts WHERE request_key=$1",[key])).rows[0].response_json).toBeNull();
  } finally {
    await admin.query("ROLLBACK");
    await replay?.catch(()=>{});
    admin.release();
  }

  const second=await createTrip(app,randomUUID(),body,{caller});
  const secondId=(second.body as {id:string}).id;
  let paused!:()=>void, resume!:()=>void;
  const reached=new Promise<void>(resolve=>{paused=resolve;});
  const blocked=new Promise<void>(resolve=>{resume=resolve;});
  const writeKey=randomUUID();
  const driver={name:"Expiry fixture",zoneId:"east",seatCapacity:1};
  const remove=__setFaultHook(async (point,client)=>{
    if(point!=="after-business-writes") return;
    await client.query("UPDATE trips SET expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",[secondId]);
    paused();
    await blocked;
  });
  const write=addDriver(app,secondId,writeKey,driver,false,{caller});
  try {
    await Promise.race([reached,write.then(()=>{throw new Error("Write never reached its commit barrier.");})]);
    expect(await purgeExpiredTrips(app)).toBe(0);
  } finally {resume();remove();}
  expect((await write).httpStatus).toBe(201);
  expect(await purgeExpiredTrips(app)).toBe(1);
  expect((await addDriver(app,secondId,writeKey,driver,false,{caller})).httpStatus).toBe(410);
});

test("historical replay permits only the contracted payload for its exact route",async()=>{
  const { requestFingerprint }=await import("../../src/contracts/index.ts");
  const tripId=(await setup.query<{id:string}>(
    "INSERT INTO trips(name,destination_label,depart_at) VALUES ('Historic fixture','Union',now()) RETURNING id")).rows[0].id;
  const trip=(await getTripSnapshot(app,tripId))!;
  const body={name:"Historic driver",zoneId:"east",seatCapacity:2};
  const registered=await addDriver(app,trip.inviteId,randomUUID(),body,true);
  expect(registered.httpStatus).toBe(201);
  const payload=registered.body as {id:string;leaveToken:string;mutationVersion:number};
  async function insertHistorical(path:string, status:number, data:object, requestBody:object) {
    const key=randomUUID();
    const outcome=status<400?"applied":"not_applied";
    await setup.query(`INSERT INTO mutation_receipts(request_key,request_fingerprint,outcome,http_status,response_json,trip_id)
      VALUES ($1,$2,$3,$4,$5,$6)`,[key,requestFingerprint("POST",path,requestBody),outcome,status,
      JSON.stringify({...data,operation:{key,outcome}}),tripId]);
    return key;
  }
  const guestPath=`/api/invites/${trip.inviteId}/drivers`;
  const guestKey=await insertHistorical(guestPath,201,payload,body);
  expect(await addDriver(app,trip.inviteId,guestKey,body,true)).toMatchObject({
    httpStatus:201,replayed:true,body:{id:payload.id,leaveToken:payload.leaveToken},
  });
  const extraKey=await insertHistorical(guestPath,201,{...payload,extra:"private"},body);
  expect((await addDriver(app,trip.inviteId,extraKey,body,true)).body).toEqual({
    receiptRedacted:true,operation:{key:extraKey,outcome:"applied"},
  });
  const crossRoute=await insertHistorical(`/api/trips/${tripId}/drivers`,201,payload,body);
  expect((await addDriver(app,tripId,crossRoute,body)).body).toEqual({
    receiptRedacted:true,operation:{key:crossRoute,outcome:"applied"},
  });
  const failureKey=await insertHistorical(guestPath,422,{error:{code:"INVALID_INPUT",message:"No",private:"private"}},body);
  expect(await addDriver(app,trip.inviteId,failureKey,body,true)).toMatchObject({
    httpStatus:422,replayed:true,body:{receiptRedacted:true,operation:{key:failureKey,outcome:"not_applied"}},
  });
});

test("ISSUE-191: migration 017 guest failures remain recoverable across purge", async () => {
  const { readFile } = await import("node:fs/promises");
  const { normalizeAddDriver, requestFingerprint } = await import("../../src/contracts/index.ts");
  const { canonicalDataset } = await import("../../src/db/dataset.ts");
  const fixtureZones = new Set(canonicalDataset.zones.map(zone => zone.id));
  const redact = await readFile(new URL("../../db/migrations/017_validate_historical_receipts.sql", import.meta.url), "utf8");
  const driver = { name: "Historical guest", zoneId: "east", seatCapacity: 2 };
  const key = randomUUID();
  const untouchedKey = randomUUID();
  const oldPurgeKey = randomUUID();
  const client = await setup.connect();
  let tripId: string;
  let inviteId: string;
  let oldInviteId: string;
  try {
    await client.query("BEGIN");
    const trips = await client.query<{ id: string; invite_id: string }>(`
      INSERT INTO trips(name,destination_label,depart_at)
      VALUES ('Migration 017 fixture','Union',now()),('Earlier purge fixture','Union',now())
      RETURNING id, invite_id
    `);
    const [trip, oldTrip] = trips.rows;
    tripId = trip.id;
    inviteId = trip.invite_id;
    oldInviteId = oldTrip.invite_id;
    await client.query("CREATE TEMP TABLE mutation_receipts (LIKE public.mutation_receipts INCLUDING DEFAULTS) ON COMMIT DROP");
    for (const [receiptKey, fixture] of [[key, trip], [untouchedKey, trip], [oldPurgeKey, oldTrip]] as const) {
      const fingerprint = requestFingerprint("POST", `/api/invites/${fixture.invite_id}/drivers`,
        normalizeAddDriver(driver, fixtureZones));
      await client.query(`
        INSERT INTO mutation_receipts(request_key,request_fingerprint,outcome,http_status,response_json,trip_id)
        VALUES ($1,$2,'not_applied',422,$3,$4)
      `, [receiptKey, fingerprint, JSON.stringify({
        error: { code: "ROSTER_LIMIT", message: "Historical diagnostic" },
        operation: { key: receiptKey, outcome: "not_applied" },
      }), fixture.id]);
    }
    await client.query(redact);
    const migrated = await client.query("SELECT * FROM mutation_receipts");
    expect(migrated.rows).toHaveLength(3);
    for (const row of migrated.rows) {
      expect(row).toMatchObject({ trip_id: null, response_json: null, payload_state: "redacted" });
    }
    await client.query(`
      INSERT INTO public.mutation_receipts(request_key,request_fingerprint,outcome,http_status,response_json,trip_id,auth_scope,payload_state)
      SELECT request_key,request_fingerprint,outcome,http_status,response_json,trip_id,auth_scope,payload_state
      FROM mutation_receipts
    `);
    // Migration 016 retained an organizer trip digest but no invite digest.
    await client.query(`
      INSERT INTO expired_trip_scopes(trip_digest)
      VALUES (sha256(convert_to('expired-trip-v1:' || $1::uuid::text,'UTF8')))
    `, [oldTrip.id]);
    await client.query("DELETE FROM trips WHERE id=$1", [oldTrip.id]);
    await client.query("COMMIT");
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }

  const { __resetAppPoolForTests } = await import("../../src/db/pool.ts");
  const { POST } = await import("../../src/app/api/invites/[inviteId]/[action]/route.ts");
  const previousEnv = {
    DATABASE_URL: process.env.DATABASE_URL,
    GROUPRIDE_USE_TEST_DATABASE: process.env.GROUPRIDE_USE_TEST_DATABASE,
    GROUPRIDE_TRUSTED_ORIGINS: process.env.GROUPRIDE_TRUSTED_ORIGINS,
  };
  const origin = "http://127.0.0.1:3100";
  Object.assign(process.env, { DATABASE_URL: appUrl, GROUPRIDE_USE_TEST_DATABASE: "1", GROUPRIDE_TRUSTED_ORIGINS: origin });
  async function retry(receiptKey: string, invite = inviteId, body = driver) {
    const response = await POST(new Request(`${origin}/api/invites/${invite}/drivers`, {
      method: "POST",
      headers: { host: "127.0.0.1:3100", origin, "content-type": "application/json", "idempotency-key": receiptKey },
      body: JSON.stringify(body),
    }), { params: Promise.resolve({ inviteId: invite, action: "drivers" }) });
    return { status: response.status, body: await response.json(), replayed: response.headers.get("idempotency-replayed") };
  }
  try {
    const failure = (receiptKey: string) => ({
      status: 422, replayed: "true",
      body: { receiptRedacted: true, operation: { key: receiptKey, outcome: "not_applied" } },
    });
    const expired = (receiptKey: string) => ({
      status: 410, replayed: "true",
      body: {
        error: { code: "TRIP_EXPIRED", message: "This trip has expired.", requestId: expect.any(String) },
        operation: { key: receiptKey, outcome: "expired" },
      },
    });
    const states = () => setup.query("SELECT request_key,trip_id,payload_state,response_json FROM mutation_receipts WHERE request_key=ANY($1)",
      [[key, untouchedKey, oldPurgeKey]]);

    expect(await retry(key)).toEqual(failure(key));
    const linked = new Map((await states()).rows.map(row => [row.request_key, row]));
    expect(linked.get(key)).toMatchObject({ trip_id: tripId, payload_state: "redacted", response_json: null });
    expect(linked.get(untouchedKey)).toMatchObject({ trip_id: null, payload_state: "redacted", response_json: null });

    await setup.query("UPDATE trips SET expires_at=clock_timestamp()-interval '1 second' WHERE id=$1", [tripId]);
    expect(await retry(key)).toEqual(expired(key));
    expect(await purgeExpiredTrips(app)).toBe(1);
    expect(await retry(key)).toEqual(expired(key));
    expect(await retry(untouchedKey)).toEqual(expired(untouchedKey));
    expect(await retry(oldPurgeKey, oldInviteId)).toEqual(failure(oldPurgeKey));

    for (const rejected of [
      await retry(key, inviteId, { ...driver, name: "Wrong request" }),
      await retry(untouchedKey, randomUUID()),
      await retry(randomUUID()),
      await retry(oldPurgeKey, oldInviteId, { ...driver, name: "Wrong old request" }),
    ]) {
      expect(rejected.status).toBe(404);
      expect(rejected.body).not.toHaveProperty("operation");
    }

    const purged = new Map((await states()).rows.map(row => [row.request_key, row]));
    expect(purged.size).toBe(3);
    expect(purged.get(key)).toMatchObject({ trip_id: null, payload_state: "expired", response_json: null });
    expect(purged.get(untouchedKey)).toMatchObject({ trip_id: null, payload_state: "redacted", response_json: null });
    expect(purged.get(oldPurgeKey)).toMatchObject({ trip_id: null, payload_state: "redacted", response_json: null });
    expect((await app.query("SELECT id FROM drivers WHERE trip_id=$1", [tripId])).rows).toEqual([]);
  } finally {
    await __resetAppPoolForTests();
    for (const [name, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test("only the owner can delete a trip and recover the deletion after purge", async () => {
  const caller = await signIn("delete-owner@example.test");
  const other = await signIn("delete-other@example.test");
  const created = await createTrip(app, randomUUID(), {
    name: "Delete me", destinationLabel: "Union", departAt: "2028-01-01T12:00:00Z",
  }, { caller });
  const { id } = created.body as { id: string };
  const key = randomUUID();
  const { inviteId } = (await getTripSnapshot(app, id, caller))!;
  expect(await getTripInvitation(app, inviteId)).toBeDefined();
  expect(() => deleteTrip(app, id, key, {})).toThrow("Sign in to continue.");
  await expect(deleteTrip(app, id, key, { caller: other })).rejects.toMatchObject({ status: 404 });
  expect((await deleteTrip(app, id, key, { caller })).body).toMatchObject({ operation: { key, outcome: "applied" } });
  expect((await listOrganizerTrips(app, caller, null, null)).trips).toEqual([]);
  expect(await getTripSnapshot(app, id, caller)).toBeUndefined();
  expect(await getTripInvitation(app, inviteId)).toBeUndefined();
  await purgeExpiredTrips(app);
  await expect(deleteTrip(app, id, key, { caller: other })).rejects.toMatchObject({ status: 404 });
  for (const retryKey of [key, randomUUID()]) {
    expect((await deleteTrip(app, id, retryKey, { caller })).body).toMatchObject({
      operation: { key: retryKey, outcome: "expired" },
    });
  }
});
