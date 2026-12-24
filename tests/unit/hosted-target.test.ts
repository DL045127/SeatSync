import { expect, test } from "vitest";
import { hostedDatabaseUrl } from "../../src/db/hosted-target.ts";

const endpoint = "ep-fictional.us-east-2.aws.neon.tech";
const pooled = endpoint.replace("ep-fictional", "ep-fictional-pooler");
const runtime = `postgresql://groupride_app:fictional@${pooled}/groupride_staging?sslmode=verify-full`;
const direct = `postgresql://groupride_setup:fictional@${endpoint}/groupride_staging?sslmode=verify-full`;
const env = { GROUPRIDE_NEON_ENDPOINT: endpoint, DATABASE_URL: runtime, GROUPRIDE_MIGRATION_DATABASE_URL: direct };

test("hosted connections pin the environment, endpoint, role and TLS", () => {
  expect(hostedDatabaseUrl(env, "staging", "runtime")).toBe(runtime);
  expect(hostedDatabaseUrl(env, "staging", "migration")).toBe(direct);
  expect(() => hostedDatabaseUrl(env, "production", "runtime")).toThrow();
  expect(() => hostedDatabaseUrl({ ...env, GROUPRIDE_MIGRATION_DATABASE_URL: direct.replace(endpoint, pooled) }, "staging", "migration")).toThrow();
  for (const url of [
    runtime.replace(pooled, endpoint),
    runtime.replace(pooled, "ep-other-pooler.us-east-2.aws.neon.tech"),
    runtime.replace("groupride_app", "groupride_setup"),
    runtime.replace("groupride_staging", "groupride_demo"),
    runtime.replace("verify-full", "require"),
    runtime + "&sslmode=disable",
    runtime + "&host=other.example.test",
  ]) {
    expect(() => hostedDatabaseUrl({ ...env, DATABASE_URL: url }, "staging", "runtime")).toThrow();
  }
});
