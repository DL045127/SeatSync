import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadEnvFile } from "node:process";
import { defineConfig, devices } from "@playwright/test";

// Browser workflow checks (W3). The app runs a production build against the
// designated TEST database on a loopback port; reset it before starting the
// production server. Serial, single worker, so each spec starts from the reset
// seed without cross-test interference. Requires Chromium installed via
// `npx playwright install chromium` and a running Compose database.

const PORT = 3100;
if (existsSync(".env")) loadEnvFile();
const fixtureDir = process.env.GROUPRIDE_E2E_DIR ??= mkdtempSync(join(tmpdir(), "groupride-e2e-"));
const TEST_DB = process.env.TEST_DATABASE_URL;
if (!TEST_DB) throw new Error("TEST_DATABASE_URL is required for the browser suite.");

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 30_000,
  expect: { timeout: 5_000 },
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npm run db:migrate -- test && npm run demo:reset -- test && npm run build && npm start -- --port ${PORT}`,
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      DATABASE_URL: TEST_DB,
      GROUPRIDE_USE_TEST_DATABASE: "1",
      GROUPRIDE_EMAIL_MODE: "fixture",
      GROUPRIDE_AUTH_FIXTURE_LOCAL: "1",
      GROUPRIDE_AUTH_KEY_VERSION: "1",
      GROUPRIDE_RATE_KEY_VERSION: "1",
      GROUPRIDE_AUTH_HMAC_KEY: randomBytes(32).toString("base64url"),
      GROUPRIDE_RATE_HMAC_KEY: randomBytes(32).toString("base64url"),
      GROUPRIDE_LOCAL_DIR: fixtureDir,
      GROUPRIDE_AUTH_ORIGIN: `http://127.0.0.1:${PORT}`,
      // The offline fixture provider: fictional places and driving times, no account or network.
      GROUPRIDE_ADDRESS_PROVIDER: "fixture",
      NEXT_TELEMETRY_DISABLED: "1",
    },
  },
});
