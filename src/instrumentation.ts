export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  const { deploymentEnvironment } = await import("./deployment/config.ts");
  const mode = deploymentEnvironment();
  if (mode === "local" && !process.env.DATABASE_URL) return;

  const hosted = mode !== "local";
  if (hosted) {
    const { isVercelRuntime } = await import("./deployment/ingress.ts");
    if (!isVercelRuntime()) throw new Error("Hosted web startup requires Vercel system environment variables.");
  }
  const { appDatabaseUrl, createPool } = await import("./db/pool.ts");
  const databaseUrl = appDatabaseUrl();
  const { startAuth } = await import("./auth/startup.ts");
  await startAuth(databaseUrl, hosted);
  if (hosted) return;
  const { startTripExpiry } = await import("./trips/expiry.ts");
  await startTripExpiry(databaseUrl);
  if (process.env.GROUPRIDE_ADDRESS_PROVIDER !== "fixture") return;
  const { purgeGuestPasses } = await import("./locations/place-passes.ts");
  const pool = createPool(databaseUrl, 1);
  try { await purgeGuestPasses(pool); } finally { await pool.end(); }
}
