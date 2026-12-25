import { afterEach, expect, test, vi } from "vitest";
import { POST } from "../../src/app/api/maintenance/cleanup/route.ts";
import { appPool } from "../../src/db/pool.ts";
import { runMaintenance } from "../../src/deployment/maintenance.ts";
import config from "../../vercel.json" with { type: "json" };

vi.mock("../../src/db/pool.ts", () => ({ appPool: vi.fn(() => ({})) }));
vi.mock("../../src/deployment/maintenance.ts", () => ({ runMaintenance: vi.fn() }));

const secret = "a".repeat(64);
function invocation(authorization?: string) {
  return new Request("https://staging.example.test/api/maintenance/cleanup", {
    method: "POST", headers: authorization ? { authorization } : undefined,
  });
}

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

test("the hourly schedule targets the POST handler and the handler checks credentials before DB access", async () => {
  expect(config.schedules["groupride-cleanup"]).toEqual({
    schedule: "0 * * * *", path: "/api/maintenance/cleanup", requestMethod: "POST",
  });
  vi.stubEnv("CRON_SECRET", secret);
  vi.stubEnv("VERCEL", undefined);
  expect((await POST(invocation(`Bearer ${secret}`))).status).toBe(404);
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("VERCEL_ENV", "production");
  for (const header of [undefined, `Bearer ${"b".repeat(64)}`, `Basic ${secret}`, "Bearer short"]) {
    expect((await POST(invocation(header))).status).toBe(401);
  }
  vi.stubEnv("CRON_SECRET", undefined);
  expect((await POST(invocation(`Bearer ${secret}`))).status).toBe(401);
  expect(appPool).not.toHaveBeenCalled();
  expect(runMaintenance).not.toHaveBeenCalled();
});

test("authorized runs report skips and failures with sanitized outcomes", async () => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("CRON_SECRET", secret);
  const info = vi.spyOn(console, "info").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(runMaintenance).mockResolvedValueOnce({ status: "already_running" });
  const skipped = await POST(invocation(`Bearer ${secret}`));
  expect(skipped.status).toBe(200);
  expect(skipped.headers.get("Cache-Control")).toBe("no-store");
  expect(await skipped.json()).toEqual({ status: "already_running" });
  expect(info).toHaveBeenCalledWith('{"event":"scheduled_cleanup","status":"already_running"}');
  vi.mocked(runMaintenance).mockRejectedValueOnce(new Error(`database driver detail ${secret}`));
  const failed = await POST(invocation(`Bearer ${secret}`));
  expect(failed.status).toBe(503);
  expect(await failed.json()).toEqual({ status: "failed" });
  expect(error).toHaveBeenCalledWith('{"event":"scheduled_cleanup","status":"failed"}');
});
