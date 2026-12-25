import { createHmac } from "node:crypto";
import type { PoolClient } from "pg";
import { authConfig } from "../auth/config.ts";
import { AuthDenial } from "../auth/session.ts";
import { deploymentEnvironment } from "./config.ts";
import { vercelAuthSource } from "./ingress.ts";

export type TrafficAction = "create" | "register" | "match";
export type TrafficIngress = { source: string | undefined; key: Buffer };

const policy = {
  create: { seconds: 3600, sourceLimit: 30, targetLimit: 10 },
  register: { seconds: 60, sourceLimit: 20, targetLimit: 60 },
  match: { seconds: 60, sourceLimit: 60, targetLimit: 30 },
} satisfies Record<TrafficAction, { seconds: number; sourceLimit: number; targetLimit: number }>;

export class TrafficLimited extends Error {
  constructor(readonly retryAfterSeconds: number) {
    super("Too many requests. Wait and try again.");
  }
}

export function readTrafficIngress(request: Request): TrafficIngress | undefined {
  if (deploymentEnvironment() === "local") return undefined;
  const config = authConfig();
  if (config.mode !== "smtp") throw new Error("Hosted admission requires configured authentication.");
  return { source: vercelAuthSource(request.headers), key: config.rateKey };
}

/** In the caller's write transaction, after authorization and before business work. */
export async function admitTraffic(client: PoolClient, action: TrafficAction, ingress: TrafficIngress, target: string) {
  if (!ingress.source) throw new AuthDenial(403, "UNTRUSTED_SOURCE", "Could not verify the request source.");
  const { seconds, sourceLimit, targetLimit } = policy[action];
  // Always take the source bucket before the target bucket. A denied target
  // rolls back the source debit with the surrounding transaction.
  for (const [scope, subject, limit] of [["source", ingress.source, sourceLimit], ["target", target, targetLimit]] as const) {
    const bucket = createHmac("sha256", ingress.key)
      .update(JSON.stringify(["hosted-admission-v1", action, scope, subject])).digest();
    const debit = await client.query(`
      INSERT INTO hosted_admission_windows AS current_window (bucket, expires_at, hits)
      VALUES ($1, clock_timestamp() + make_interval(secs => $2::int), 1)
      ON CONFLICT (bucket) DO UPDATE SET
        hits = CASE WHEN current_window.expires_at <= statement_timestamp() THEN 1 ELSE current_window.hits + 1 END,
        expires_at = CASE WHEN current_window.expires_at <= statement_timestamp()
          THEN clock_timestamp() + make_interval(secs => $2::int) ELSE current_window.expires_at END
      WHERE current_window.expires_at <= statement_timestamp() OR current_window.hits < $3
    `, [bucket, seconds, limit]);
    if (!debit.rowCount) {
      const { rows: [result] } = await client.query<{ retry_after: number }>(`
        SELECT greatest(1, ceil(extract(epoch FROM expires_at - clock_timestamp())))::int AS retry_after
        FROM hosted_admission_windows WHERE bucket = $1
      `, [bucket]);
      throw new TrafficLimited(result.retry_after);
    }
  }
}
