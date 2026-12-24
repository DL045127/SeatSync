import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { emailSchema } from "../contracts/auth.ts";

type Env = Readonly<Record<string, string | undefined>>;
export type AuthConfig = {
  origin: string;
  secure: boolean;
  cookieName: string;
  mode: "off";
} | {
  origin: string;
  secure: boolean;
  cookieName: string;
  mode: "fixture" | "smtp";
  otpKey: Buffer;
  otpVersion: string;
  rateKey: Buffer;
  rateVersion: string;
  previousRateKey?: Buffer;
  previousRateVersion?: string;
  smtp?: {
    host: string; port: number; secure: boolean; from: string; user: string; password: string;
  };
};

function required(env: Env, name: string): string {
  const value = env[name];
  if (!value?.trim()) throw new Error(`Missing authentication configuration: ${name}`);
  return value;
}
function key(env: Env, name: string): Buffer {
  const value = required(env, name);
  const bytes = Buffer.from(value, "base64url");
  if (bytes.length !== 32 || bytes.toString("base64url") !== value || new Set(bytes).size < 8) {
    throw new Error(`Invalid authentication key: ${name}`);
  }
  return bytes;
}
export const keyFingerprint = (value: Buffer) => createHash("sha256").update(value).digest("hex");

export function authConfig(env: Env = process.env): AuthConfig {
  const mode = env.GROUPRIDE_EMAIL_MODE;
  if (mode !== "off" && mode !== "fixture" && mode !== "smtp") throw new Error("Select an explicit email mode.");
  // The installed Next.js route handlers do not expose a trustworthy socket peer.
  // The local pilot intentionally supports only direct loopback, with one source bucket.
  if (env.GROUPRIDE_AUTH_PROXY_HEADER) throw new Error("Proxy authentication ingress has not been verified.");
  const origin = new URL(required(env, "GROUPRIDE_AUTH_ORIGIN"));
  const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname);
  if (origin.origin !== env.GROUPRIDE_AUTH_ORIGIN || !["https:", "http:"].includes(origin.protocol)
    || (origin.protocol === "http:" && !loopback)) throw new Error("Invalid authentication origin.");
  const secure = origin.protocol === "https:";
  const base = { origin: origin.origin, secure, cookieName: secure ? "__Host-groupride-session" : `groupride-local-session-${origin.port || "80"}` };
  if (mode === "off") return { ...base, mode };
  const otpKey = key(env, "GROUPRIDE_AUTH_HMAC_KEY");
  const rateKey = key(env, "GROUPRIDE_RATE_HMAC_KEY");
  if (otpKey.equals(rateKey)) throw new Error("Authentication keys must be distinct.");
  const otpVersion = required(env, "GROUPRIDE_AUTH_KEY_VERSION");
  const rateVersion = required(env, "GROUPRIDE_RATE_KEY_VERSION");
  const previousRateKey = env.GROUPRIDE_PREVIOUS_RATE_HMAC_KEY ? key(env, "GROUPRIDE_PREVIOUS_RATE_HMAC_KEY") : undefined;
  const previousRateVersion = env.GROUPRIDE_PREVIOUS_RATE_KEY_VERSION;
  if (!!previousRateKey !== !!previousRateVersion || previousRateVersion === rateVersion
    || previousRateKey?.equals(rateKey) || previousRateKey?.equals(otpKey)) throw new Error("Invalid previous rate key configuration.");
  const enabled: EnabledAuthConfig = { ...base, mode, otpKey, rateKey, otpVersion, rateVersion, previousRateKey, previousRateVersion };
  if (mode === "fixture") {
    if (!loopback || secure || env.GROUPRIDE_AUTH_FIXTURE_LOCAL !== "1") throw new Error("Fixture email requires explicit local loopback launch.");
    return enabled;
  }
  const host = required(env, "GROUPRIDE_SMTP_HOST");
  if (!isIP(host) && !/^[a-zA-Z0-9.-]+$/.test(host)) throw new Error("Invalid SMTP host.");
  const port = Number(required(env, "GROUPRIDE_SMTP_PORT"));
  const tls = required(env, "GROUPRIDE_SMTP_TLS");
  if (!Number.isInteger(port) || port < 1 || port > 65535 || !["implicit", "starttls"].includes(tls)) throw new Error("Invalid SMTP transport.");
  return { ...enabled, smtp: { host, port, secure: tls === "implicit", from: emailSchema.parse(required(env, "GROUPRIDE_SMTP_FROM")), user: required(env, "GROUPRIDE_SMTP_USER"), password: required(env, "GROUPRIDE_SMTP_PASSWORD") } };
}

export type EnabledAuthConfig = Exclude<AuthConfig, { mode: "off" }>;

export interface BoundAuthConfig {
  mail_mode: string;
  otp_version: string;
  otp_fingerprint: string;
  rate_version: string;
  rate_fingerprint: string;
  previous_rate_version: string | null;
  previous_rate_fingerprint: string | null;
  rotation_deadline: Date | null;
}

/** Validate the entire configuration against the dataset before admitting mail. */
export function assertBoundAuthConfig(config: EnabledAuthConfig, row: BoundAuthConfig | undefined, now: Date) {
  if (!row || row.mail_mode !== config.mode || row.otp_version !== config.otpVersion
    || row.otp_fingerprint !== keyFingerprint(config.otpKey) || row.rate_version !== config.rateVersion
    || row.rate_fingerprint !== keyFingerprint(config.rateKey)) throw new Error("Authentication dataset configuration mismatch.");
  if (row.rotation_deadline && row.rotation_deadline > now) {
    if (!config.previousRateKey || row.previous_rate_version !== config.previousRateVersion
      || row.previous_rate_fingerprint !== keyFingerprint(config.previousRateKey)) throw new Error("Missing or incorrect previous rate-limit key.");
  }
}

/** The production mail launch is intentionally a direct, explicit loopback
 * Next server. Next's request adapter does not expose the actual socket peer. */
export function assertAuthLaunch(config: AuthConfig, argv = process.argv, port = process.env.PORT) {
  if (config.mode === "off") return;
  const hosts = argv.flatMap((arg,index) => arg === "--hostname" || arg === "-H"
    ? [argv[index+1]] : arg.startsWith("--hostname=") ? [arg.slice(11)] : []);
  const origin = new URL(config.origin);
  if (hosts.length !== 1 || hosts[0] !== "127.0.0.1" || origin.hostname !== "127.0.0.1" || config.secure
    || !port || Number(origin.port || "80") !== Number(port)) {
    throw new Error("Enabled mail requires an explicit production HTTP loopback bind and matching origin and port.");
  }
}
