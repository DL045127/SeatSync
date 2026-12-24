export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  const { deploymentEnvironment } = await import("./deployment/config.ts");
  const mode = deploymentEnvironment();
  if (mode === "local" && !process.env.DATABASE_URL) return;

  const { appDatabaseUrl, createPool } = await import("./db/pool.ts");
  const { startTripExpiry } = await import("./trips/expiry.ts");
  const databaseUrl = appDatabaseUrl();
  if (mode !== "local") throw new Error("Hosted web startup requires the DEPLOY-2 ingress configuration.");
  const { startAuth } = await import("./auth/startup.ts");
  await startAuth(databaseUrl);
  await startTripExpiry(databaseUrl);
  if (process.env.GROUPRIDE_ADDRESS_PROVIDER !== "fixture") return;
  const { purgeGuestPasses } = await import("./locations/place-passes.ts");
  const pool = createPool(databaseUrl, 1);
  try { await purgeGuestPasses(pool); } finally { await pool.end(); }
}
