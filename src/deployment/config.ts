import { parseMasterText } from "../locations/master-key.ts";
import { addressProvider } from "../locations/config.ts";
import { authConfig } from "../auth/config.ts";

type Env = Readonly<Record<string, string | undefined>>;

export function deploymentEnvironment(env: Env = process.env): "local" | "staging" | "production" {
  const mode = env.GROUPRIDE_ENVIRONMENT;
  const hostedVercel = (env.VERCEL === "1" || !!env.VERCEL_ENV) && env.VERCEL_ENV !== "development";
  if (mode === "production" && env.VERCEL_ENV === "preview") {
    throw new Error("Vercel Preview cannot select the GroupRide production environment.");
  }
  if (mode === "staging" || mode === "production") return mode;
  if (!hostedVercel && (mode === undefined || mode === "local")) return "local";
  throw new Error("Select a valid GROUPRIDE_ENVIRONMENT. Hosted Vercel requires staging or production.");
}

export type TripCreationMode = "zone" | "address" | "choice";

export function tripCreationMode(env: Env = process.env): TripCreationMode {
  if (deploymentEnvironment(env) !== "local") return "address";
  return addressProvider(env) === "off" ? "zone" : "choice";
}

/** Validate hosted settings before opening any connections or starting workers. */
export function validateDeploymentEnvironment(env: Env = process.env) {
  const mode = deploymentEnvironment(env);
  if (mode === "local") return mode;
  if (env.GROUPRIDE_ADDRESS_PROVIDER !== "geoapify" || env.GROUPRIDE_EMAIL_MODE !== "smtp" ||
      env.GROUPRIDE_USE_TEST_DATABASE || env.GROUPRIDE_AUTH_FIXTURE_LOCAL || env.GROUPRIDE_LOCAL_DIR) {
    throw new Error("Hosted GroupRide requires Geoapify, SMTP and no local fixture or database overrides.");
  }
  if (!env.GEOAPIFY_API_KEY?.trim()) throw new Error("Hosted GroupRide requires GEOAPIFY_API_KEY.");
  const selection = parseMasterText(env.GROUPRIDE_SELECTION_SECRET ?? "").toString("base64url");
  if ([env.GROUPRIDE_AUTH_HMAC_KEY, env.GROUPRIDE_RATE_HMAC_KEY, env.GROUPRIDE_PREVIOUS_RATE_HMAC_KEY,
    env.GEOAPIFY_API_KEY.trim(), env.CRON_SECRET].includes(selection)) {
    throw new Error("Hosted GroupRide requires an independent GROUPRIDE_SELECTION_SECRET.");
  }
  const auth = authConfig(env);
  const origin = new URL(auth.origin);
  if (!auth.secure || ["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname) ||
      (env.GROUPRIDE_TRUSTED_ORIGINS !== undefined && env.GROUPRIDE_TRUSTED_ORIGINS !== auth.origin)) {
    throw new Error("Hosted GroupRide requires one exact non-loopback HTTPS origin.");
  }
  const database = URL.parse(env.DATABASE_URL ?? "");
  if (!database || database.protocol !== "postgresql:" || !database.hostname ||
      ["127.0.0.1", "localhost", "[::1]"].includes(database.hostname) ||
      ["/groupride_demo", "/groupride_test"].includes(database.pathname)) {
    throw new Error("Hosted GroupRide requires a non-local PostgreSQL DATABASE_URL.");
  }
  return mode;
}
