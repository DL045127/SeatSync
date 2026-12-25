import { randomUUID } from "node:crypto";
import { audit } from "./audit.ts";
import { appPool } from "../db/pool.ts";
import { readJsonBody, rejectCrossSite } from "../app/api/http.ts";
import { expectedSessionSchema, instanceSchema } from "../contracts/auth.ts";
import { deploymentEnvironment } from "../deployment/config.ts";
import { trustedHostedAuthority, vercelAuthSource } from "../deployment/ingress.ts";
import { authConfig } from "./config.ts";
import { mailTransport } from "./mail.ts";
import { activity, probeSession, requestCode, signOut, verifyCode } from "./service.ts";
import { AuthDenial, cookieToken, sessionCookie } from "./session.ts";

type Action = "email/request" | "email/verify" | "session" | "activity" | "sign-out" | "sign-out-all";

function respond(status: number, body: unknown, extra?: HeadersInit) {
  const headers = new Headers(extra);
  headers.set("Cache-Control", "no-store");
  headers.set("Referrer-Policy", "no-referrer");
  return status === 204 ? new Response(null, { status, headers }) : Response.json(body, { status, headers });
}
function fail(status: number, code: string, message: string, retryAfter?: number) {
  return respond(status, { error: { code, message, requestId: randomUUID() } },
    retryAfter ? { "Retry-After": String(retryAfter) } : undefined);
}

export async function authRoute(request: Request, action: Action): Promise<Response> {
  const response = await handleAuthRoute(request, action);
  if (action !== "session" && action !== "activity") {
    audit(action, response.status);
  }
  return response;
}

async function handleAuthRoute(request: Request, action: Action): Promise<Response> {
  try {
    const config = authConfig();
    const hosted = deploymentEnvironment() !== "local";
    const authority = new URL(config.origin).host;
    if (hosted ? !trustedHostedAuthority(request.headers) : request.headers.get("host") !== authority) {
      return fail(403, "CROSS_SITE_REQUEST", "Untrusted host.");
    }
    if (action !== "session") {
      if (request.headers.get("origin") !== config.origin || rejectCrossSite(request, { GROUPRIDE_TRUSTED_ORIGINS: config.origin })) {
        return fail(403, "CROSS_SITE_REQUEST", "Untrusted origin.");
      }
    }
    const emailAction = action === "email/request" || action === "email/verify";
    const source = hosted && emailAction ? vercelAuthSource(request.headers) : undefined;
    if (hosted && emailAction && !source) {
      return fail(403, "UNTRUSTED_SOURCE", "Could not verify the source of this sign-in request.");
    }
    const token = cookieToken(request, config);
    const pool = appPool();
    if (action === "session") {
      const instance = instanceSchema.safeParse(request.headers.get("x-groupride-session"));
      const attempt = instanceSchema.safeParse(request.headers.get("x-groupride-attempt"));
      const result = await probeSession(pool, token, instance.success ? instance.data : null, attempt.success ? attempt.data : null);
      return respond(result.status, result.body);
    }
    let raw = await readJsonBody(request);
    if (raw instanceof Response) {
      const failure = await raw.clone().json().catch(() => null);
      if (emailAction && failure?.error?.message === "Request body is not valid JSON.") raw = undefined;
      else return raw;
    }
    if (emailAction) {
      if (config.mode === "off") return fail(503, "MAIL_UNAVAILABLE", "Email sign-in is unavailable.");
      const result = action === "email/request"
        ? await requestCode(pool, config, async mail => {
          try { await mailTransport(config)(mail); }
          catch (error) { audit("delivery", 503); throw error; }
          audit("delivery", 202);
        }, token, raw, source)
        : await verifyCode(pool, config, token, raw, source);
      const headers = new Headers();
      if (result.retryAfter) headers.set("Retry-After", String(result.retryAfter));
      if (result.cookie) headers.set("Set-Cookie", sessionCookie(config, result.cookie.token, result.cookie.maxAge));
      return respond(result.status, result.body, headers);
    }
    const parsed = expectedSessionSchema.safeParse(raw);
    if (!parsed.success) return fail(400, "INVALID_INPUT", "Invalid expected session.");
    if (action === "activity") {
      const result = await activity(pool, token, parsed.data.expectedInstance);
      return respond(result.status, result.body);
    }
    const result = await signOut(pool, token, parsed.data.expectedInstance, action === "sign-out-all");
    const headers = result.cookie ? { "Set-Cookie": sessionCookie(config, result.cookie.token, result.cookie.maxAge) } : undefined;
    return respond(result.status, result.body, headers);
  } catch (error) {
    if (error instanceof AuthDenial) return fail(error.status, error.code, error.message);
    return fail(503, "AUTH_UNAVAILABLE", "Authentication is temporarily unavailable. Recheck your session before retrying.", action === "email/request" ? 60 : undefined);
  }
}
