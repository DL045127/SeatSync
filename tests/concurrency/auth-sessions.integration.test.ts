import { randomBytes, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createPool } from "../../src/db/pool.ts";
import { runSetup } from "../../src/db/setup.ts";
import { testDatabase, assertLocalTarget, appRole } from "../../src/db/local-target.ts";
import { authConfig, type EnabledAuthConfig } from "../../src/auth/config.ts";
import { activity, authTransaction, probeSession, requestCode, signOut, sweepAuth, verifyCode } from "../../src/auth/service.ts";
import type { CodeMail } from "../../src/auth/mail.ts";
import { authorizeOrganizer, authorizeTripOwner, type OrganizerCaller } from "../../src/auth/authorization.ts";
import { tokenDigest } from "../../src/auth/session.ts";
import { admit, buckets, lockBuckets } from "../../src/auth/limits.ts";

if (existsSync(".env")) loadEnvFile();
const setupUrl = process.env.TEST_SETUP_DATABASE_URL!;
const appUrl = process.env.TEST_DATABASE_URL!;
assertLocalTarget(appUrl, testDatabase, appRole);
const config = authConfig({
  GROUPRIDE_EMAIL_MODE: "fixture", GROUPRIDE_AUTH_ORIGIN: "http://127.0.0.1:3100",
  GROUPRIDE_AUTH_FIXTURE_LOCAL: "1",
  GROUPRIDE_AUTH_HMAC_KEY: randomBytes(32).toString("base64url"),
  GROUPRIDE_RATE_HMAC_KEY: randomBytes(32).toString("base64url"),
  GROUPRIDE_AUTH_KEY_VERSION: "1", GROUPRIDE_RATE_KEY_VERSION: "1",
}) as EnabledAuthConfig;
const app = createPool(appUrl);
const setup = createPool(setupUrl);
const mail: CodeMail[] = [];
const transport = async (message: CodeMail) => { mail.push(message); };

beforeAll(async () => { await runSetup(setupUrl, testDatabase, "reset"); });
let poolsClosed = false;
afterAll(async () => { if (!poolsClosed) { await app.end(); await setup.end(); } });

test("AUTH-01/02/03/05/16/20: independent challenges, durable guesses, digest sessions, explicit activity, revocation and delivery limits", async () => {
  const email = "fake@example.test";
  const one = await requestCode(app, config, transport, undefined, { email: " FAKE@example.test ", expectedInstance: null });
  expect(one.status).toBe(202);
  const firstId = (one.body as { challengeId: string }).challengeId;
  expect(mail).toHaveLength(1);
  expect((await app.query("SELECT count(*)::int AS count FROM organizer_users")).rows[0].count).toBe(0);
  expect((await requestCode(app, config, transport, undefined, { email, expectedInstance: null })).status).toBe(429);
  // Move only the admitted issue timestamps, not the challenge expiry.
  await setup.query("UPDATE organizer_auth_attempts SET occurred_at = clock_timestamp() - interval '61 seconds'");
  const two = await requestCode(app, config, transport, undefined, { email, expectedInstance: null });
  expect(two.status).toBe(202);
  const secondId = (two.body as { challengeId: string }).challengeId;
  expect(mail).toHaveLength(2);
  const wrongCode = mail[0].code === "000000" ? "000001" : "000000";
  const wrong = await verifyCode(app, config, undefined, { email, challengeId: firstId, expectedInstance: null, code: wrongCode, attemptId: randomUUID() });
  expect(wrong.status).toBe(401);
  expect((await app.query("SELECT failed_attempts FROM organizer_email_challenges WHERE id=$1",[firstId])).rows[0].failed_attempts).toBe(1);
  const parallel = await Promise.all([randomUUID(), randomUUID()].map(attemptId => verifyCode(app, config, undefined,
    { email, challengeId: firstId, expectedInstance: null, code: mail[0].code, attemptId })));
  expect(parallel.map(r => r.status).sort()).toEqual([200,401]);
  const login = parallel.find(r=>r.status===200)!;
  const token = login.cookie!.token;
  const info = login.body as { instance: string; user: { id: string; email: string } };
  expect(info.user.email).toBe(email);
  const caller: OrganizerCaller = { scope:"organizer", token, instance:info.instance, organizerId:info.user.id };
  await authTransaction(app,"read",async client=>{
    const authorized=await authorizeOrganizer(client,caller,false);
    expect(authorized.user_id).toBe(info.user.id);
    expect(()=>authorizeTripOwner(caller,info.user.id)).not.toThrow();
    expect(()=>authorizeTripOwner(caller,randomUUID())).toThrow();
    expect(()=>authorizeTripOwner({scope:"legacy"},info.user.id)).toThrow();
  });
  await expect(authTransaction(app,"write",client=>authorizeOrganizer(client,{...caller,organizerId:randomUUID()},true))).rejects.toMatchObject({code:"SESSION_CHANGED"});
  expect(login.cookie!.maxAge).toBeLessThanOrEqual(90*86400);
  expect(login.cookie!.maxAge).toBeGreaterThan(90*86400-5);
  const stored = await app.query<{ token_hash: Buffer }>("SELECT token_hash FROM organizer_sessions WHERE id=$1",[info.instance]);
  expect(stored.rows[0].token_hash).toEqual(tokenDigest(token));
  expect((await probeSession(app,token,null,null)).status).toBe(409);
  expect((await probeSession(app,token,info.instance,null)).status).toBe(200);
  const second = await verifyCode(app,config,undefined,{email,challengeId:secondId,expectedInstance:null,code:mail[1].code,attemptId:randomUUID()});
  expect(second.status).toBe(200);
  expect((second.body as typeof info).user.id).toBe(info.user.id);
  const secondInstance = (second.body as typeof info).instance;
  await setup.query("UPDATE organizer_sessions SET idle_expires_at = clock_timestamp() + interval '1 day' WHERE id=$1",[info.instance]);
  const before = await app.query("SELECT idle_expires_at FROM organizer_sessions WHERE id=$1",[info.instance]);
  await probeSession(app,token,info.instance,null);
  expect((await app.query("SELECT idle_expires_at FROM organizer_sessions WHERE id=$1",[info.instance])).rows).toEqual(before.rows);
  await activity(app,token,info.instance);
  expect((await app.query("SELECT idle_expires_at FROM organizer_sessions WHERE id=$1",[info.instance])).rows[0].idle_expires_at.getTime()).toBeGreaterThan(before.rows[0].idle_expires_at.getTime());
  // Day 89. Lose the activity response and recover the exact fixed ceiling by readback.
  await setup.query(`UPDATE organizer_sessions SET issued_at=now()-interval '89 days',
    idle_expires_at=now()+interval '1 hour',absolute_expires_at=now()+interval '1 day' WHERE id=$1`, [info.instance]);
  const ceiling = (await setup.query("SELECT absolute_expires_at FROM organizer_sessions WHERE id=$1",[info.instance])).rows[0];
  await activity(app,token,info.instance);
  expect((await probeSession(app,token,info.instance,null)).body).toMatchObject({expiresAt:ceiling.absolute_expires_at.toISOString()});
  expect((await signOut(app, token, info.instance, false)).status).toBe(204);
  expect((await probeSession(app,token,info.instance,null)).body).toEqual({user:null});
  await expect(authTransaction(app,"write",client=>authorizeOrganizer(client,caller,true))).rejects.toMatchObject({code:"AUTH_REQUIRED"});
  expect((await probeSession(app,second.cookie!.token,secondInstance,null)).status).toBe(200);
  expect((await signOut(app,second.cookie!.token,secondInstance,true)).status).toBe(204);
  expect((await probeSession(app,second.cookie!.token,secondInstance,null)).body).toEqual({user:null});
  await sweepAuth(app);
  expect((await app.query("SELECT count(*)::int AS count FROM organizer_sessions")).rows[0].count).toBe(0);
  expect((await app.query("SELECT count(*)::int AS count FROM organizer_users")).rows[0].count).toBe(1);
  const delivery = await requestCode(app,config,async()=>{ throw new Error("mock transport failure"); },undefined,{email:"delivery@example.test",expectedInstance:null});
  expect(delivery.status).toBe(503);
  expect((await requestCode(app,config,transport,undefined,{email:"delivery@example.test",expectedInstance:null})).status).toBe(429);
});

test("invalid proofs, exhausted challenges, explicit resend and exact deadline denial", async () => {
  const email = "other@example.test";
  const start = await requestCode(app, config, transport, undefined, {email,expectedInstance:null});
  const first = (start.body as {challengeId:string}).challengeId;
  const original = mail.at(-1)!;
  const userBefore = (await app.query("SELECT count(*)::int AS count FROM organizer_users")).rows[0].count;
  const wrong = original.code === "000000" ? "000001" : "000000";
  for (let i=0;i<5;i++) {
    expect((await verifyCode(app,config,undefined,{email,expectedInstance:null,challengeId:first,code:wrong,attemptId:randomUUID()})).status).toBe(401);
  }
  expect((await app.query("SELECT failed_attempts FROM organizer_email_challenges WHERE id=$1",[first])).rows[0].failed_attempts).toBe(5);
  expect((await verifyCode(app,config,undefined,{email,expectedInstance:null,challengeId:first,code:original.code,attemptId:randomUUID()})).status).toBe(401);
  expect((await app.query("SELECT count(*)::int AS count FROM organizer_users")).rows[0].count).toBe(userBefore);
  await setup.query("UPDATE organizer_auth_attempts SET occurred_at = clock_timestamp() - interval '61 seconds' WHERE kind='issue'");
  const next = await requestCode(app,config,transport,undefined,{email,expectedInstance:null});
  const nextId = (next.body as {challengeId:string}).challengeId;
  const nextCode = mail.at(-1)!.code;
  await setup.query("UPDATE organizer_auth_attempts SET occurred_at = clock_timestamp() - interval '61 seconds' WHERE kind='issue'");
  const replacement = await requestCode(app,config,transport,undefined,{email,expectedInstance:null,resendChallengeId:nextId});
  expect(replacement.status).toBe(202);
  expect((await verifyCode(app,config,undefined,{email,expectedInstance:null,challengeId:nextId,code:nextCode,attemptId:randomUUID()})).status).toBe(401);
  const replacementId = (replacement.body as {challengeId:string}).challengeId;
  await setup.query("UPDATE organizer_email_challenges SET issued_at=clock_timestamp()-interval '10 minutes',expires_at=clock_timestamp() WHERE id=$1",[replacementId]);
  expect((await verifyCode(app,config,undefined,{email,expectedInstance:null,challengeId:replacementId,code:mail.at(-1)!.code,attemptId:randomUUID()})).status).toBe(401);
  const before = (await app.query("SELECT count(*)::int AS count FROM organizer_auth_attempts WHERE kind='verify' AND scope='email'")).rows[0].count;
  await verifyCode(app,config,undefined,{email,expectedInstance:null,challengeId:randomUUID(),code:"000000",attemptId:randomUUID()});
  expect((await app.query("SELECT count(*)::int AS count FROM organizer_auth_attempts WHERE kind='verify' AND scope='email'")).rows[0].count).toBe(before);
});

test("AUTH-05/16: session expiry is checked after database lock waits", async () => {
  const email = "lock@example.test";
  const issued = await requestCode(app, config, transport, undefined, {email, expectedInstance:null});
  expect(issued.status).toBe(202);
  const challengeId = (issued.body as {challengeId:string}).challengeId;
  const verified = await verifyCode(app, config, undefined, {email, challengeId, code:mail.at(-1)!.code,
    expectedInstance:null, attemptId:randomUUID()});
  expect(verified.status).toBe(200);
  const instance = (verified.body as {instance:string}).instance;
  const token = verified.cookie!.token;
  const blocker = await setup.connect();
  try {
    await blocker.query("BEGIN");
    await blocker.query("SELECT id FROM organizer_sessions WHERE id=$1 FOR UPDATE",[instance]);
    const attempt = activity(app,token,instance).then(()=>null, error=>error);
    // Observe the real PostgreSQL lock wait before advancing expiry.
    let waiting = false;
    for (let i=0;i<100;i++) {
      await blocker.query('SELECT pg_stat_clear_snapshot()');
      const result=await blocker.query<{waiting:boolean}>(`SELECT EXISTS(
        SELECT 1 FROM pg_stat_activity WHERE usename='groupride_app'
        AND pg_backend_pid() = ANY(pg_blocking_pids(pid))) AS waiting`);
      if(result.rows[0].waiting){waiting=true;break;}
      await new Promise(resolve=>setTimeout(resolve,10));
    }
    expect(waiting).toBe(true);
    await blocker.query("UPDATE organizer_sessions SET idle_expires_at=clock_timestamp() WHERE id=$1",[instance]);
    await blocker.query("COMMIT");
    expect(await attempt).toMatchObject({code:"SESSION_CHANGED"});
    expect((await probeSession(app,token,instance,null)).body).toEqual({user:null});
  } finally { await blocker.query("ROLLBACK"); blocker.release(); }
});

test("AUTH-03/20: pending delivery releases the only connection and does not bypass cooldown", async () => {
  const pool = createPool(appUrl, 1);
  const input = { email:"parallel+delivery@example.test", expectedInstance:null };
  let release!: () => void;
  let started!: () => void;
  const ready = new Promise<void>(resolve => { started = resolve; });
  const gate = new Promise<void>(resolve => { release = resolve; });
  const first = requestCode(pool, config, async () => { started(); await gate; }, undefined, input);
  try {
    await Promise.race([ready, first.then(() => { throw new Error("Missing delivery"); })]);
    const denied = await requestCode(pool, config, transport, undefined, input);
    expect(denied.status).toBe(429);
    expect(denied.retryAfter).toBeGreaterThan(0);
    expect(denied.retryAfter).toBeLessThanOrEqual(60);
    await setup.query("UPDATE organizer_auth_attempts SET occurred_at=occurred_at-interval '61 seconds' WHERE scope='email'");
    const later = await requestCode(pool, config, transport, undefined, input);
    expect(later.status).toBe(202);
  } finally {
    release();
    await pool.end();
  }
  expect((await first).status).toBe(202);
});

test("AUTH-20: final source debit dominates mailbox cooldown and sender window expires exactly", async () => {
  const client = await app.connect();
  const selected = buckets({...config,rateKey:randomBytes(32)}, "issue", "limits@example.test");
  const now = new Date("2030-01-02T00:00:00Z");
  try {
    await client.query("BEGIN");
    await lockBuckets(client, selected);
    const seed = async (index:number, count:number, age:number) => {
      const bucket = selected[index];
      await client.query(`INSERT INTO organizer_auth_attempts(kind,scope,subject_digest,occurred_at)
        SELECT 'issue',$1,$2,$3 FROM generate_series(1,$4::int)`,
        [bucket.scope,bucket.digests[0],new Date(now.getTime()-age),count]);
    };
    await seed(0,19,1000);
    await seed(1,1,1000);
    expect(await admit(client,selected,now,true)).toBe(3599);
    expect(await admit(client,selected,now,false)).toBe(3599);
    await seed(2,100,0);
    expect(await admit(client,selected,new Date(now.getTime()+86_399_999),true)).toBe(1);
    expect(await admit(client,selected,new Date(now.getTime()+86_400_000),true)).toBe(0);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("AUTH-12/20: offline key rotation preserves admission history and reset removes authentication data", async () => {
  const email = "rotation@example.test";
  await requestCode(app,config,transport,undefined,{email,expectedInstance:null});
  await app.end();
  await setup.end();
  poolsClosed = true;
  const oldEnv = {...process.env};
  const nextOtp = randomBytes(32).toString("base64url");
  const nextRate = randomBytes(32).toString("base64url");
  Object.assign(process.env,{
    GROUPRIDE_EMAIL_MODE:"fixture",GROUPRIDE_AUTH_ORIGIN:"http://127.0.0.1:3100",GROUPRIDE_AUTH_FIXTURE_LOCAL:"1",
    GROUPRIDE_AUTH_HMAC_KEY:nextOtp,GROUPRIDE_RATE_HMAC_KEY:nextRate,GROUPRIDE_AUTH_KEY_VERSION:"2",GROUPRIDE_RATE_KEY_VERSION:"2",
    GROUPRIDE_PREVIOUS_RATE_HMAC_KEY:config.rateKey.toString("base64url"),GROUPRIDE_PREVIOUS_RATE_KEY_VERSION:"1",
  });
  try {
    await runSetup(setupUrl,testDatabase,"rotate-auth");
    const rotated = authConfig() as EnabledAuthConfig;
    const fresh = createPool(appUrl);
    try {
      const rate = await requestCode(fresh,rotated,transport,undefined,{email,expectedInstance:null});
      expect(rate.status).toBe(429);
      const data = await fresh.query("SELECT count(*)::int AS count FROM organizer_email_challenges WHERE consumed_at IS NULL AND superseded_at IS NULL");
      expect(data.rows[0].count).toBe(0);
    } finally { await fresh.end(); }
    // Issue a challenge under the new OTP key while the rate-key overlap is
    // still active. An invalid OTP-only rotation must preserve the entire row.
    const overlapApp = createPool(appUrl);
    const overlapSetup = createPool(setupUrl);
    const outstandingEmail = "overlap-rotation@example.test";
    const readState = async () => {
      const reader = createPool(setupUrl);
      try {
        return {
          config: (await reader.query("SELECT * FROM organizer_auth_config")).rows,
          challenges: (await reader.query("SELECT * FROM organizer_email_challenges ORDER BY id")).rows,
          attempts: (await reader.query("SELECT * FROM organizer_auth_attempts ORDER BY kind,scope,subject_digest,occurred_at")).rows,
        };
      } finally { await reader.end(); }
    };
    let outstandingId: string;
    try {
      // The earlier cases can fill the shared send bucket; age only its send
      // events beyond the cooldown, still retaining the previous-key history.
      await overlapSetup.query("UPDATE organizer_auth_attempts SET occurred_at=clock_timestamp()-interval '2 hours' WHERE kind='issue'");
      const issued = await requestCode(overlapApp,rotated,transport,undefined,{email:outstandingEmail,expectedInstance:null});
      expect(issued.status).toBe(202);
      outstandingId = (issued.body as {challengeId:string}).challengeId;
    } finally { await overlapApp.end(); await overlapSetup.end(); }
    const before = await readState();
    process.env.GROUPRIDE_AUTH_HMAC_KEY = randomBytes(32).toString("base64url");
    process.env.GROUPRIDE_AUTH_KEY_VERSION = "3";
    delete process.env.GROUPRIDE_PREVIOUS_RATE_HMAC_KEY;
    delete process.env.GROUPRIDE_PREVIOUS_RATE_KEY_VERSION;
    await expect(runSetup(setupUrl,testDatabase,"rotate-auth")).rejects.toThrow("previous rate-limit key");
    expect(await readState()).toEqual(before);
    process.env.GROUPRIDE_PREVIOUS_RATE_KEY_VERSION = "1";
    process.env.GROUPRIDE_PREVIOUS_RATE_HMAC_KEY = randomBytes(32).toString("base64url");
    await expect(runSetup(setupUrl,testDatabase,"rotate-auth")).rejects.toThrow("previous rate-limit key");
    expect(await readState()).toEqual(before);
    process.env.GROUPRIDE_PREVIOUS_RATE_HMAC_KEY = config.rateKey.toString("base64url");
    process.env.GROUPRIDE_PREVIOUS_RATE_KEY_VERSION = "wrong";
    await expect(runSetup(setupUrl,testDatabase,"rotate-auth")).rejects.toThrow("previous rate-limit key");
    expect(await readState()).toEqual(before);
    process.env.GROUPRIDE_PREVIOUS_RATE_KEY_VERSION = "1";
    await runSetup(setupUrl,testDatabase,"rotate-auth");
    const after = await readState();
    expect(after.config[0]).toMatchObject({otp_version:"3",rate_version:"2",
      previous_rate_version:"1",rotation_deadline:before.config[0].rotation_deadline});
    expect(after.attempts).toEqual(before.attempts);
    expect(after.challenges.find(row=>row.id===outstandingId)?.superseded_at).toBeInstanceOf(Date);
    const restarted = createPool(appUrl);
    try {
      const current = authConfig() as EnabledAuthConfig;
      const result = await requestCode(restarted,current,transport,undefined,{email:outstandingEmail,expectedInstance:null});
      expect(result.status).toBe(429);
    } finally { await restarted.end(); }
    await runSetup(setupUrl,testDatabase,"reset");
    const check = createPool(appUrl);
    try {
      const counts = await check.query(`SELECT
        (SELECT count(*)::int FROM organizer_users) AS users,
        (SELECT count(*)::int FROM organizer_sessions) AS sessions,
        (SELECT count(*)::int FROM organizer_email_challenges) AS challenges,
        (SELECT count(*)::int FROM organizer_auth_attempts) AS attempts,
        (SELECT count(*)::int FROM organizer_auth_config) AS config`);
      expect(counts.rows[0]).toEqual({users:0,sessions:0,challenges:0,attempts:0,config:0});
    } finally { await check.end(); }
  } finally {
    for (const key of Object.keys(process.env)) if (!(key in oldEnv)) delete process.env[key];
    Object.assign(process.env,oldEnv);
  }
});
