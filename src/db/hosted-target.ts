import { appRole, setupRole } from "./local-target.ts";

export type HostedEnvironment = "staging" | "production";

export function hostedDatabaseName(environment: HostedEnvironment) {
  return `groupride_${environment}`;
}

export function hostedDatabaseUrl(
  env: Readonly<Record<string, string | undefined>>,
  environment: HostedEnvironment,
  connection: "runtime" | "migration",
): string {
  const key = connection === "runtime" ? "DATABASE_URL" : "GROUPRIDE_MIGRATION_DATABASE_URL";
  const url = URL.parse(env[key] ?? "");
  // Pin the direct endpoint independently of either credential. The pooled
  // endpoint must refer to the very same Neon compute.
  const endpoint = env.GROUPRIDE_NEON_ENDPOINT ?? "";
  const match = /^(ep-[a-z0-9-]+)(\.[a-z0-9.-]+\.neon\.tech)$/.exec(endpoint);
  const host = match && connection === "runtime" ? `${match[1]}-pooler${match[2]}` : endpoint;
  const role = connection === "runtime" ? appRole : setupRole;
  if (!match || match[1].endsWith("-pooler") || !url || url.protocol !== "postgresql:" ||
      url.hostname !== host || (url.port && url.port !== "5432") || url.username !== role || !url.password ||
      url.pathname !== `/${hostedDatabaseName(environment)}` || url.hash ||
      url.searchParams.size !== 1 || url.searchParams.get("sslmode") !== "verify-full") {
    throw new Error(`Invalid ${key} for the declared ${environment} Neon endpoint, role or TLS mode.`);
  }
  return url.href;
}
