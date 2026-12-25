import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { POST as legacyGuestPost } from "../../src/app/api/invites/[inviteId]/[action]/route.ts";
import { POST as guestPost } from "../../src/app/api/guest/[action]/route.ts";
import { readOrganizerRequest } from "../../src/app/api/http.ts";
import { authRoute } from "../../src/auth/http.ts";
import { buckets } from "../../src/auth/limits.ts";
import { authConfig, type EnabledAuthConfig } from "../../src/auth/config.ts";
import { probeSession, requestCode, verifyCode } from "../../src/auth/service.ts";
import { startAuth } from "../../src/auth/startup.ts";
import { appDatabaseUrl } from "../../src/db/pool.ts";
import { vercelAuthSource } from "../../src/deployment/ingress.ts";
import { register } from "../../src/instrumentation.ts";
import { startTripExpiry } from "../../src/trips/expiry.ts";

vi.mock("../../src/db/pool.ts", () => ({ appPool: vi.fn(() => ({})), appDatabaseUrl: vi.fn(), createPool: vi.fn() }));
vi.mock("../../src/auth/service.ts", () => ({
  probeSession: vi.fn(), requestCode: vi.fn(), verifyCode: vi.fn(),
}));
vi.mock("../../src/auth/startup.ts", () => ({ startAuth: vi.fn() }));
vi.mock("../../src/trips/expiry.ts", () => ({ startTripExpiry: vi.fn() }));

const origin = "https://staging.example.test";
const staging = {
  VERCEL: "1", VERCEL_ENV: "production", GROUPRIDE_ENVIRONMENT: "staging",
  GROUPRIDE_AUTH_ORIGIN: origin, GROUPRIDE_EMAIL_MODE: "smtp", GROUPRIDE_AUTH_PROXY_HEADER: undefined,
  GROUPRIDE_TRUSTED_ORIGINS: undefined, GROUPRIDE_PREVIOUS_RATE_KEY_VERSION: undefined,
  GROUPRIDE_PREVIOUS_RATE_HMAC_KEY: undefined, GROUPRIDE_AUTH_KEY_VERSION: "1", GROUPRIDE_RATE_KEY_VERSION: "1",
  GROUPRIDE_AUTH_HMAC_KEY: randomBytes(32).toString("base64url"),
  GROUPRIDE_RATE_HMAC_KEY: randomBytes(32).toString("base64url"),
  GROUPRIDE_SMTP_HOST: "mail.example.test", GROUPRIDE_SMTP_PORT: "465", GROUPRIDE_SMTP_TLS: "implicit",
  GROUPRIDE_SMTP_FROM: "sender@example.test", GROUPRIDE_SMTP_USER: "fixture", GROUPRIDE_SMTP_PASSWORD: "fixture",
};
const trusted = { host: "staging.example.test", "x-forwarded-proto": "https" };

function request(overrides: Record<string, string | undefined> = {}, method = "POST") {
  const headers = new Headers({ ...trusted, origin, "content-type": "application/json" });
  for (const [name, value] of Object.entries(overrides)) {
    if (value === undefined) headers.delete(name);
    else headers.set(name, value);
  }
  return new Request(origin, { method, headers, body: method === "POST" ? "{}" : undefined });
}

beforeEach(() => {
  for (const [name, value] of Object.entries(staging)) vi.stubEnv(name, value);
});
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});

test("hosted startup validates its Vercel runtime before DB startup and skips local cleanup", async () => {
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  vi.stubEnv("NEXT_PHASE", "phase-production-build");
  vi.stubEnv("VERCEL", undefined);
  await expect(register()).resolves.toBeUndefined();
  expect(appDatabaseUrl).not.toHaveBeenCalled();
  vi.stubEnv("NEXT_PHASE", undefined);
  await expect(register()).rejects.toThrow("Vercel system environment variables");
  expect(appDatabaseUrl).not.toHaveBeenCalled();
  vi.stubEnv("VERCEL", "1");
  vi.mocked(appDatabaseUrl).mockReturnValue("fictional-runtime-url");
  await expect(register()).resolves.toBeUndefined();
  expect(startAuth).toHaveBeenCalledWith("fictional-runtime-url", true);
  expect(startTripExpiry).not.toHaveBeenCalled();
});

test("Vercel source buckets normalize IPv4, mapped IPv4 and IPv6 prefixes", () => {
  const source = (value: string) => vercelAuthSource(new Headers({ ...trusted, "x-forwarded-for": value }), staging);
  expect(source("192.0.2.10")).toBe("192.0.2.10");
  expect(source("::FFFF:192.0.2.10")).toBe("192.0.2.10");
  expect(source("2001:0DB8:abcd:0000:0000:0000:0000:0001")).toBe("2001:db8:abcd:0::/64");
  expect(source("2001:db8:abcd::cafe")).toBe("2001:db8:abcd:0::/64");
  expect(source("2001:db8:abcd:1::1")).toBe("2001:db8:abcd:1::/64");
  expect(source("::1")).toBe("0:0:0:0::/64");
  for (const invalid of ["192.0.2.10, 192.0.2.11", "192.0.2.10:443", "[::1]", "fe80::1%en0", "not-an-ip"]) {
    expect(source(invalid)).toBeUndefined();
  }
  expect(vercelAuthSource(new Headers({ ...trusted, "x-forwarded-for": "192.0.2.10" }), { ...staging, VERCEL: undefined })).toBeUndefined();
  const config = authConfig(staging) as EnabledAuthConfig;
  const selected = (address: string) => buckets(config, "issue", "fixture@example.test", source(address));
  expect(selected("::ffff:c000:20a")).toEqual(selected("192.0.2.10"));
  expect(selected("192.0.2.10")[0].digests).not.toEqual(selected("192.0.2.11")[0].digests);
  expect(selected("192.0.2.10").slice(1)).toEqual(selected("192.0.2.11").slice(1));
});

test("hosted auth validates the origin and source before invoking OTP services", async () => {
  const valid = { "x-forwarded-for": "192.0.2.10" };
  for (const overrides of [
    { host: "alias.example.test", ...valid }, { "x-forwarded-proto": "http", ...valid },
    { origin: undefined, ...valid }, { origin: "https://other.example.test", ...valid },
    { "sec-fetch-site": "cross-site", ...valid }, { "x-real-ip": "192.0.2.10" },
    { "x-forwarded-for": "192.0.2.10, 192.0.2.11" },
  ]) {
    expect((await authRoute(request(overrides), "email/request")).status).toBe(403);
    expect((await authRoute(request(overrides), "email/verify")).status).toBe(403);
  }
  expect(requestCode).not.toHaveBeenCalled();
  expect(verifyCode).not.toHaveBeenCalled();
  vi.mocked(requestCode).mockResolvedValue({ status: 202, body: {} });
  vi.mocked(verifyCode).mockResolvedValue({ status: 200, body: {}, cookie: { token: "fixture", maxAge: 600 } });
  expect((await authRoute(request(valid), "email/request")).status).toBe(202);
  expect(vi.mocked(requestCode).mock.calls[0].at(-1)).toBe("192.0.2.10");
  const verified = await authRoute(request(valid), "email/verify");
  expect(verified.status).toBe(200);
  expect(vi.mocked(verifyCode).mock.calls[0].at(-1)).toBe("192.0.2.10");
  expect(verified.headers.get("set-cookie")).toBe("__Host-groupride-session=fixture; Path=/; HttpOnly; SameSite=Lax; Max-Age=600; Secure");
  vi.mocked(probeSession).mockResolvedValue({ status: 200, body: { user: null } });
  const session = await authRoute(request({ origin: undefined }, "GET"), "session");
  expect(session.status).toBe(200);
  expect(session.headers.get("set-cookie")).toBeNull();
});

test("guest and organizer handlers require the canonical HTTPS ingress", async () => {
  const params = Promise.resolve({ inviteId: "fixture", action: "drivers" });
  expect((await legacyGuestPost(request(), { params })).status).toBe(404);
  for (const overrides of [{ host: "alias.example.test" }, { "x-forwarded-proto": undefined }, { origin: undefined }]) {
    expect((await guestPost(request(overrides), { params })).status).toBe(403);
    expect(() => readOrganizerRequest(request(overrides))).toThrow("Untrusted organizer request.");
  }
  // The guest write advances to request-key validation without an organizer cookie.
  expect((await guestPost(request(), { params })).status).toBe(400);
  const missingCredential = new Request(`${origin}/api/guest/invitation?inviteId=fixture`, {
    method: "POST", headers: { ...trusted, origin, "content-type": "application/json" }, body: '{"payload":{}}',
  });
  expect((await guestPost(missingCredential, { params: Promise.resolve({ action: "invitation" }) })).status).toBe(400);
  const organizer = request({
    "x-groupride-protocol": "2", "x-groupride-session": "385babb5-9828-4580-981b-6a7db7b0587f",
    "x-groupride-organizer": "8d39ef84-c371-464d-82c6-650086352239", cookie: `__Host-groupride-session=${"A".repeat(43)}`,
  });
  expect(readOrganizerRequest(organizer).scope).toBe("organizer");
});

test("direct loopback continues ignoring forwarded client identity", async () => {
  vi.stubEnv("VERCEL", undefined);
  vi.stubEnv("VERCEL_ENV", undefined);
  vi.stubEnv("GROUPRIDE_ENVIRONMENT", "local");
  vi.stubEnv("GROUPRIDE_AUTH_ORIGIN", "http://127.0.0.1:3100");
  vi.mocked(requestCode).mockResolvedValue({ status: 202, body: {} });
  const local = request({ host: "127.0.0.1:3100", origin: "http://127.0.0.1:3100", "x-forwarded-for": "192.0.2.10" });
  expect((await authRoute(local, "email/request")).status).toBe(202);
  expect(vi.mocked(requestCode).mock.calls[0].at(-1)).toBeUndefined();
});
