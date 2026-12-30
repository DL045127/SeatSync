import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test as base, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { createPool } from "../../src/db/pool.ts";
import { assertLocalTarget, setupRole, testDatabase } from "../../src/db/local-target.ts";

const origin = "http://127.0.0.1:3100";
type StorageState = Awaited<ReturnType<BrowserContext["storageState"]>>;

export async function freshOrganizer(browser: Browser) {
  const directory = process.env.GROUPRIDE_E2E_DIR;
  if (!directory) throw new Error("Missing local e2e fixture mail directory.");
  const context = await browser.newContext({ baseURL: origin });
  try {
    const page = await context.newPage();
    await page.goto("/sign-in");
    await page.getByLabel("Email address").fill(`workflow-${randomUUID()}@example.test`);
    const issued = page.waitForResponse(response => response.url().endsWith("/api/auth/email/request") && response.ok());
    await page.getByRole("button", { name: "Email a code" }).click();
    const { label } = await (await issued).json();
    const { code } = JSON.parse(await readFile(join(directory, "test-auth-mail", label + ".json"), "utf8"));
    await page.getByLabel("Verification code").fill(code);
    await page.getByRole("button", { name: "Verify code" }).click();
    await page.waitForURL("**/my-trips");
    return await context.storageState();
  } finally { await context.close(); }
}

/** Use the real browser login once for the existing owner regression fixtures. */
export const test = base.extend<object, { organizerState: StorageState }>({
  organizerState: [async ({ browser }, use) => {
    await use(await freshOrganizer(browser));
  }, { scope: "worker" }],
  storageState: async ({ organizerState }, provide) => provide(organizerState),
});

export async function organizerHeaders(page: Page) {
  const instance = await page.evaluate(() => JSON.parse(localStorage.getItem("groupride.organizer") ?? "null")?.instance);
  const response = await page.request.get("/api/auth/session", { headers: { "X-GroupRide-Session": instance } });
  const { user } = await response.json();
  if (!response.ok() || !user?.id) throw new Error("Browser fixture has no verified organizer.");
  return { "X-GroupRide-Protocol": "2", "X-GroupRide-Session": instance, "X-GroupRide-Organizer": user.id, Origin: origin };
}

export async function legacyTrip(name: string) {
  const url = process.env.TEST_SETUP_DATABASE_URL;
  if (!url) throw new Error("Missing test setup database URL.");
  assertLocalTarget(url, testDatabase, setupRole);
  const pool = createPool(url, 1);
  try {
    const result = await pool.query<{ id: string }>(
      "INSERT INTO trips(name,destination_label,depart_at) VALUES ($1,'Union','2028-01-01T12:00:00Z') RETURNING id", [name],
    );
    return result.rows[0].id;
  } finally { await pool.end(); }
}
