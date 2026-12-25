import { createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { emailRequestSchema, emailVerifySchema } from "../contracts/auth.ts";
import { assertDataset } from "../db/dataset.ts";
import { datasetLock } from "../db/local-target.ts";
import { withTransaction } from "../db/transaction.ts";
import { assertBoundAuthConfig, keyFingerprint, type BoundAuthConfig, type EnabledAuthConfig } from "./config.ts";
import { admit, buckets, databaseNow, lockBuckets, sweepRateAttempts } from "./limits.ts";
import type { MailTransport } from "./mail.ts";
import { assertExpected, authRequired, findSession, liveSession, sessionChanged, sessionInfo, tokenDigest } from "./session.ts";

type Result<T> = { status: number; body: T; retryAfter?: number; cookie?: { token: string; maxAge: number } };
const error = (status: number, code: string, message: string, retryAfter?: number): Result<unknown> =>
  ({ status, body: { error: { code, message, requestId: randomUUID() } }, retryAfter });
const invalid = () => error(400, "INVALID_INPUT", "Invalid sign-in request.");
const invalidCode = () => error(401, "INVALID_CODE", "The code is invalid or expired.");
const throttled = (seconds: number) => error(429, "AUTH_RATE_LIMIT", "Too many sign-in attempts. Try again later.", seconds);

export async function authTransaction<T>(pool: Pool, mode: "read" | "write", action: (client: PoolClient) => Promise<T>): Promise<T> {
  return withTransaction(pool, mode, async client => {
    await client.query("SELECT pg_advisory_xact_lock_shared($1::int,$2::int)", [...datasetLock]);
    await assertDataset(client);
    return action(client);
  });
}

export async function bindAuthConfig(client: PoolClient, config: EnabledAuthConfig) {
  const otpFingerprint = keyFingerprint(config.otpKey);
  const rateFingerprint = keyFingerprint(config.rateKey);
  await client.query("SELECT public.bind_organizer_auth_config($1,$2,$3,$4,$5)",
    [config.mode, config.otpVersion, otpFingerprint, config.rateVersion, rateFingerprint]);
  const row = (await client.query<BoundAuthConfig>("SELECT * FROM organizer_auth_config")).rows[0];
  assertBoundAuthConfig(config, row, await databaseNow(client));
}

function mac(config: EnabledAuthConfig, id: string, email: string, code: string): Buffer {
  return createHmac("sha256", config.otpKey).update(JSON.stringify(["organizer-email-otp-v1", id, email, code])).digest();
}
type Challenge = {
  id: string; canonical_email: string; expected_instance: string | null; code_mac: Buffer; key_version: string;
  expires_at: Date; failed_attempts: number; consumed_at: Date | null; superseded_at: Date | null;
};
async function lockChallenge(client: PoolClient, id?: string): Promise<Challenge | undefined> {
  if (!id) return undefined;
  return (await client.query<Challenge>("SELECT * FROM organizer_email_challenges WHERE id = $1 FOR UPDATE", [id])).rows[0];
}
function validChallenge(row: Challenge | undefined, email: string, expected: string | null, config: EnabledAuthConfig, now: Date): row is Challenge {
  return !!row && row.canonical_email === email && row.expected_instance === expected && row.key_version === config.otpVersion
    && row.expires_at > now && row.failed_attempts < 5 && !row.consumed_at && !row.superseded_at;
}

export async function requestCode(pool: Pool, config: EnabledAuthConfig, transport: MailTransport, token: string | undefined, raw: unknown, source?: string): Promise<Result<unknown>> {
  const parsed = emailRequestSchema.safeParse(raw);
  const body = parsed.success ? parsed.data : undefined;
  const selected = buckets(config, "issue", body?.email, source);
  const decision = await authTransaction(pool, "write", async client => {
    await bindAuthConfig(client, config);
    await lockBuckets(client, selected);
    const prior = await lockChallenge(client, body?.resendChallengeId);
    const current = await findSession(client, token);
    const now = await databaseNow(client);
    const validResend = !!body && (!body.resendChallengeId || validChallenge(prior, body.email, body.expectedInstance, config, now));
    const expectedMatches = !!body && (liveSession(current, now) ? current.id : null) === body.expectedInstance;
    const limit = await admit(client, selected, now, validResend && expectedMatches);
    if (limit) return { response: throttled(limit) };
    if (!body) return { response: invalid() };
    if (!expectedMatches) return { response: error(409, "SESSION_CHANGED", "The browser session changed.") };
    if (!validResend) {
      return { response: invalidCode() };
    }
    if (prior) await client.query("UPDATE organizer_email_challenges SET superseded_at = $2 WHERE id = $1", [prior.id, now]);
    const id = randomUUID();
    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    await client.query(`INSERT INTO organizer_email_challenges
      (id,canonical_email,expected_instance,key_version,code_mac,issued_at,expires_at)
      VALUES ($1,$2,$3,$4,$5,$6,$6::timestamptz + interval '10 minutes')`,
      [id, body.email, body.expectedInstance, config.otpVersion, mac(config, id, body.email, code), now]);
    const label = id.slice(0, 8);
    return { response: { status: 202, body: { challengeId: id, label, issuedAt: now.toISOString(), expiresIn: 600, resendAfter: 60 } },
      mail: { recipient: body.email, code, label, issuedAt: now.toISOString() } };
  });
  if ("mail" in decision && decision.mail) {
    try { await transport(decision.mail); }
    catch { return error(503, "MAIL_UNAVAILABLE", "Email delivery could not be confirmed. Try after the resend interval.", 60); }
  }
  return decision.response;
}

export async function verifyCode(pool: Pool, config: EnabledAuthConfig, token: string | undefined, raw: unknown, source?: string): Promise<Result<unknown>> {
  const parsed = emailVerifySchema.safeParse(raw);
  const body = parsed.success ? parsed.data : undefined;
  const selected = buckets(config, "verify", body?.email, source);
  const result = await authTransaction(pool, "write", async client => {
    await bindAuthConfig(client, config);
    await lockBuckets(client, selected);
    const challenge = await lockChallenge(client, body?.challengeId);
    const initial = await findSession(client, token);
    // Existing user locks precede session row locks, ordered identically to logout.
    const target = body ? (await client.query<{ id: string }>("SELECT id FROM organizer_users WHERE canonical_email = $1", [body.email])).rows[0] : undefined;
    const users = [...new Set([initial?.user_id, target?.id].filter((id): id is string => !!id))].sort();
    for (const id of users) await client.query("SELECT id FROM organizer_users WHERE id = $1 FOR UPDATE", [id]);
    const current = await findSession(client, token, "update");
    const now = await databaseNow(client);
    const sampledAt = performance.now();
    const valid = !!body && validChallenge(challenge, body.email, body.expectedInstance, config, now);
    const expectedMatches = !!body && (liveSession(current, now) ? current.id : null) === body.expectedInstance;
    const limit = await admit(client, selected, now, valid && expectedMatches);
    if (limit) return throttled(limit);
    if (!body) return invalid();
    if (!valid || !challenge) return invalidCode();
    // Keep the source debit even for a stale expected instance.
    const active = liveSession(current, now) ? current : undefined;
    if ((active?.id ?? null) !== body.expectedInstance) return error(409, "SESSION_CHANGED", "The browser session changed.");
    if (!timingSafeEqual(challenge.code_mac, mac(config, challenge.id, body.email, body.code))) {
      await client.query("UPDATE organizer_email_challenges SET failed_attempts = failed_attempts + 1 WHERE id = $1", [challenge.id]);
      return invalidCode();
    }
    const userId = target?.id ?? (await client.query<{ id: string }>(
      "INSERT INTO organizer_users(canonical_email,verified_at,created_at) VALUES ($1,$2,$2) RETURNING id", [body.email, now])).rows[0].id;
    const sessionToken = randomBytes(32).toString("base64url");
    const instance = randomUUID();
    await client.query("UPDATE organizer_email_challenges SET consumed_at = $2 WHERE id = $1", [challenge.id, now]);
    if (active) await client.query("UPDATE organizer_sessions SET revoked_at = $2 WHERE id = $1", [active.id, now]);
    const session = (await client.query<{ idle_expires_at: Date; absolute_expires_at: Date }>(`
      INSERT INTO organizer_sessions(id,attempt_id,token_hash,user_id,issued_at,last_activity_at,idle_expires_at,absolute_expires_at)
      VALUES ($1,$2,$3,$4,$5,$5,$5::timestamptz + interval '2592000 seconds',$5::timestamptz + interval '7776000 seconds')
      RETURNING idle_expires_at, absolute_expires_at`,
      [instance, body.attemptId, tokenDigest(sessionToken), userId, now])).rows[0];
    return { status: 200, body: { user: { id: userId, email: body.email }, instance, attemptId: body.attemptId, expiresAt: session.idle_expires_at.toISOString() },
      cookie: { token: sessionToken, maxAge: Math.max(0, Math.floor((session.absolute_expires_at.getTime() - now.getTime()) / 1000)) }, sampledAt };
  });
  if ("sampledAt" in result && result.cookie && typeof result.sampledAt === "number") {
    const elapsed = performance.now() - result.sampledAt;
    return { status: result.status, body: result.body,
      cookie: { token: result.cookie.token, maxAge: Math.max(0, Math.floor(result.cookie.maxAge - elapsed / 1000)) } };
  }
  return result;
}

export async function probeSession(pool: Pool, token: string | undefined, instance: string | null, attempt: string | null) {
  return authTransaction(pool, "read", async client => {
    const row = await findSession(client, token);
    if (!liveSession(row, await databaseNow(client))) return { status: 200, body: { user: null } };
    if (instance !== row.id && attempt !== row.attempt_id) {
      return { status: 409, body: { error: { code: "SESSION_CHANGED", message: "The browser session changed.", requestId: randomUUID() }, instance: row.id } };
    }
    return { status: 200, body: sessionInfo(row) };
  });
}

export async function activity(pool: Pool, token: string | undefined, expected: string) {
  return authTransaction(pool, "write", async client => {
    const row = await findSession(client, token, "update");
    const now = await databaseNow(client);
    const active = assertExpected(row, expected, now);
    if (!active) throw authRequired();
    const updated = await client.query<{ idle_expires_at: Date }>(`
      UPDATE organizer_sessions SET last_activity_at = GREATEST(last_activity_at,$2),
        idle_expires_at = LEAST(absolute_expires_at,GREATEST(idle_expires_at,$2::timestamptz + interval '2592000 seconds'))
      WHERE id = $1 RETURNING idle_expires_at`, [active.id, now]);
    return { status: 200, body: { expiresAt: updated.rows[0].idle_expires_at.toISOString() } };
  });
}

export async function signOut(pool: Pool, token: string | undefined, expected: string, all: boolean): Promise<Result<unknown>> {
  return authTransaction(pool, "write", async client => {
    const initial = await findSession(client, token);
    if (initial) await client.query("SELECT id FROM organizer_users WHERE id = $1 FOR UPDATE", [initial.user_id]);
    if (all && initial) await client.query("SELECT id FROM organizer_sessions WHERE user_id = $1 ORDER BY id FOR UPDATE", [initial.user_id]);
    const row = await findSession(client, token, "update");
    const now = await databaseNow(client);
    if (!liveSession(row, now)) {
      if (!all) return { status: 204, body: null };
      throw authRequired();
    }
    if (row.id !== expected) throw sessionChanged();
    await client.query(`UPDATE organizer_sessions SET revoked_at = $2 WHERE ${all ? "user_id" : "id"} = $1 AND revoked_at IS NULL`,
      [all ? row.user_id : row.id, now]);
    return { status: 204, body: null, cookie: { token: "", maxAge: 0 } };
  });
}

export async function purgeAuthBatch(client: PoolClient) {
  const challenges = await client.query(`DELETE FROM organizer_email_challenges WHERE id IN (
      SELECT id FROM organizer_email_challenges WHERE expires_at <= clock_timestamp()
        OR consumed_at IS NOT NULL OR superseded_at IS NOT NULL ORDER BY id LIMIT 100 FOR UPDATE SKIP LOCKED)`);
  const sessions = await client.query(`DELETE FROM organizer_sessions WHERE id IN (
      SELECT id FROM organizer_sessions WHERE idle_expires_at <= clock_timestamp()
        OR absolute_expires_at <= clock_timestamp() OR revoked_at IS NOT NULL ORDER BY id LIMIT 100 FOR UPDATE SKIP LOCKED)`);
  return { challenges: challenges.rowCount ?? 0, sessions: sessions.rowCount ?? 0 };
}

export async function sweepAuth(pool: Pool) {
  await authTransaction(pool, "write", purgeAuthBatch);
  await authTransaction(pool, "write", sweepRateAttempts);
}
