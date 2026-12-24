import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import type { AuthConfig } from "./config.ts";
import type { SessionInfo } from "../contracts/auth.ts";

export class AuthDenial extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}
export const sessionChanged = () => new AuthDenial(409, "SESSION_CHANGED", "The browser session changed. Verify your identity again.");
export const authRequired = () => new AuthDenial(401, "AUTH_REQUIRED", "Sign in to continue.");
export const tokenDigest = (token: string) => createHash("sha256").update(token).digest();

export type SessionRow = {
  id: string; attempt_id: string; user_id: string; canonical_email: string;
  issued_at: Date; idle_expires_at: Date; absolute_expires_at: Date; revoked_at: Date | null;
};
export function liveSession(row: SessionRow | undefined, now: Date): row is SessionRow {
  return !!row && !row.revoked_at && row.idle_expires_at > now && row.absolute_expires_at > now;
}
export function sessionInfo(row: SessionRow): SessionInfo {
  return {
    user: { id: row.user_id, email: row.canonical_email }, instance: row.id, attemptId: row.attempt_id,
    expiresAt: new Date(Math.min(row.idle_expires_at.getTime(), row.absolute_expires_at.getTime())).toISOString(),
  };
}

export function cookieToken(request: Request, config: AuthConfig): string | undefined {
  const cookies = request.headers.get("cookie")?.split(";") ?? [];
  const matching = cookies.map(value => value.trim()).filter(value => value.startsWith(config.cookieName + "="));
  if (matching.length !== 1) return undefined;
  const token = matching[0].slice(config.cookieName.length + 1);
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : undefined;
}
export function sessionCookie(config: AuthConfig, token: string, maxAge: number) {
  return `${config.cookieName}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${config.secure ? "; Secure" : ""}`;
}

export async function findSession(client: PoolClient, token: string | undefined, lock?: "share" | "update"): Promise<SessionRow | undefined> {
  if (!token) return undefined;
  const result = await client.query<SessionRow>(
    `SELECT s.id, s.attempt_id, s.user_id, u.canonical_email, s.issued_at,
       s.idle_expires_at, s.absolute_expires_at, s.revoked_at
     FROM organizer_sessions s JOIN organizer_users u ON u.id = s.user_id
     WHERE s.token_hash = $1 ${lock === "share" ? "FOR SHARE OF s" : lock === "update" ? "FOR UPDATE OF s" : ""}`,
    [tokenDigest(token)],
  );
  return result.rows[0];
}

export function assertExpected(row: SessionRow | undefined, expected: string | null, now: Date) {
  const active = liveSession(row, now) ? row : undefined;
  if ((active?.id ?? null) !== expected) throw sessionChanged();
  return active;
}
