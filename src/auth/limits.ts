import { createHmac } from "node:crypto";
import type { PoolClient } from "pg";
import type { EnabledAuthConfig } from "./config.ts";

type Kind = "issue" | "verify";
type Scope = "source" | "email" | "global";
type Window = { seconds: number; max: number };
type Bucket = { kind: Kind; scope: Scope; digests: Buffer[]; windows: Window[] };
const namespace = 1196575045;
const issueEmail = [{ seconds: 60, max: 1 }, { seconds: 3600, max: 5 }, { seconds: 86400, max: 10 }];
const verifyEmail = [{ seconds: 3600, max: 20 }];
const sourceWindows = (kind: Kind) => [{ seconds: 3600, max: kind === "issue" ? 20 : 60 }];

function subject(key: Buffer, kind: Kind, scope: Scope, value: string) {
  return createHmac("sha256", key).update(JSON.stringify(["auth-limit-v1", kind, scope, value])).digest();
}
export function buckets(config: EnabledAuthConfig, kind: Kind, email?: string): Bucket[] {
  function bucket(scope: Scope, value: string, windows: Window[]): Bucket {
    const digests = [subject(config.rateKey, kind, scope, value)];
    if (config.previousRateKey) digests.push(subject(config.previousRateKey, kind, scope, value));
    return { kind, scope, digests, windows };
  }
  // Next route handlers have no trusted direct socket. A forged forwarded
  // header cannot enlarge the local deployment's single source allowance.
  const result = [bucket("source", "unknown", sourceWindows(kind))];
  if (email) {
    result.push(bucket("email", email, kind === "issue" ? issueEmail : verifyEmail));
    if (kind === "issue") result.push(bucket("global", "sender", [{ seconds: 86400, max: 100 }]));
  }
  return result;
}

export async function lockBuckets(client: PoolClient, selected: Bucket[]) {
  const keys = [...new Set(selected.flatMap(bucket => bucket.digests.map(digest => digest.readInt32BE(0))))].sort((a, b) => a - b);
  for (const lock of keys) await client.query("SELECT pg_advisory_xact_lock($1::int, $2::int)", [namespace, lock]);
}

export async function databaseNow(client: PoolClient): Promise<Date> {
  return (await client.query<{ now: Date }>("SELECT clock_timestamp() AS now")).rows[0].now;
}

async function count(client: PoolClient, bucket: Bucket, now: Date) {
  const result = await client.query<{ occurred_at: Date }>(
    `SELECT occurred_at FROM organizer_auth_attempts
     WHERE kind = $1 AND scope = $2 AND subject_digest = ANY($3::bytea[])
       AND occurred_at > $4::timestamptz - interval '24 hours' AND occurred_at <= $4
     ORDER BY occurred_at`,
    [bucket.kind, bucket.scope, bucket.digests, now],
  );
  return result.rows.map(row => row.occurred_at.getTime());
}
function waitFor(events: number[], windows: Window[], now: number) {
  let wait = 0;
  for (const window of windows) {
    const active = events.filter(time => time > now - window.seconds * 1000 && time <= now);
    if (active.length >= window.max) {
      wait = Math.max(wait, Math.ceil((active[active.length - window.max] + window.seconds * 1000 - now) / 1000), 1);
    }
  }
  return wait;
}
async function debit(client: PoolClient, bucket: Bucket, now: Date) {
  await client.query("INSERT INTO organizer_auth_attempts(kind,scope,subject_digest,occurred_at) VALUES ($1,$2,$3,$4)",
    [bucket.kind, bucket.scope, bucket.digests[0], now]);
}

/** Caller must hold every selected lock and use the same post-wait DB time. */
export async function admit(client: PoolClient, selected: Bucket[], now: Date, validMailbox: boolean): Promise<number> {
  const source = selected[0];
  const sourceEvents = await count(client, source, now);
  const time = now.getTime();
  const sourceWait = waitFor(sourceEvents, source.windows, time);
  if (sourceWait) {
    let wait = sourceWait;
    if (validMailbox) for (const bucket of selected.slice(1)) {
      wait = Math.max(wait, waitFor(await count(client, bucket, now), bucket.windows, time));
    }
    return wait;
  }
  await debit(client, source, now);
  if (!validMailbox) return 0;
  let denied = 0;
  for (const bucket of selected.slice(1)) {
    denied = Math.max(denied, waitFor(await count(client, bucket, now), bucket.windows, time));
  }
  if (denied) return Math.max(denied, waitFor([...sourceEvents, time], source.windows, time));
  for (const bucket of selected.slice(1)) await debit(client, bucket, now);
  return 0;
}

export async function sweepRateAttempts(client: PoolClient) {
  // Lock one digest at a time in the same namespace as admission. Each
  // transaction handles a bounded batch; concurrently active scopes are skipped.
  const rows = await client.query<{ subject_digest: Buffer }>(`
    SELECT DISTINCT subject_digest FROM organizer_auth_attempts
    WHERE occurred_at <= clock_timestamp() - interval '24 hours'
    ORDER BY subject_digest LIMIT 100
  `);
  const locks = [...new Set(rows.rows.map(row => row.subject_digest.readInt32BE(0)))].sort((a, b) => a - b);
  for (const lock of locks) {
    const acquired = await client.query<{ acquired: boolean }>(
      "SELECT pg_try_advisory_xact_lock($1::int,$2::int) AS acquired", [namespace, lock]);
    if (!acquired.rows[0].acquired) continue;
    for (const { subject_digest: digest } of rows.rows.filter(row => row.subject_digest.readInt32BE(0) === lock)) {
      await client.query(`DELETE FROM organizer_auth_attempts WHERE ctid IN (
        SELECT ctid FROM organizer_auth_attempts WHERE subject_digest = $1
        AND occurred_at <= clock_timestamp() - interval '24 hours' LIMIT 100
      )`, [digest]);
    }
  }
}
