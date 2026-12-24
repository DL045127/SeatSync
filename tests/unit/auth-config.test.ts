import { randomBytes } from "node:crypto";
import { expect, test } from "vitest";
import { authConfig, assertAuthLaunch } from "../../src/auth/config.ts";

const env = {
  GROUPRIDE_EMAIL_MODE: "fixture", GROUPRIDE_AUTH_ORIGIN: "http://127.0.0.1:3100",
  GROUPRIDE_AUTH_FIXTURE_LOCAL: "1", GROUPRIDE_AUTH_KEY_VERSION: "1", GROUPRIDE_RATE_KEY_VERSION: "1",
  GROUPRIDE_AUTH_HMAC_KEY: randomBytes(32).toString("base64url"), GROUPRIDE_RATE_HMAC_KEY: randomBytes(32).toString("base64url"),
};
test("authentication configuration fails closed for unsafe modes and secrets", () => {
  expect(authConfig(env).cookieName).toBe("groupride-local-session-3100");
  const config=authConfig(env);
  expect(()=>assertAuthLaunch(config,["next","start","--hostname","127.0.0.1"],"3100")).not.toThrow();
  expect(()=>assertAuthLaunch(config,["next","start","--hostname","0.0.0.0"],"3100")).toThrow();
  expect(()=>assertAuthLaunch(config,["next","start","--hostname","127.0.0.1"],"3101")).toThrow();
  expect(authConfig({...env,GROUPRIDE_AUTH_ORIGIN:"http://127.0.0.1:3101"}).cookieName).toBe("groupride-local-session-3101");
  for (const change of [
    {GROUPRIDE_EMAIL_MODE:undefined}, {GROUPRIDE_AUTH_ORIGIN:"http://example.com"},
    {GROUPRIDE_AUTH_ORIGIN:"https://example.com"}, {GROUPRIDE_AUTH_FIXTURE_LOCAL:undefined},
    {GROUPRIDE_AUTH_HMAC_KEY:"placeholder"}, {GROUPRIDE_RATE_HMAC_KEY:env.GROUPRIDE_AUTH_HMAC_KEY},
    {GROUPRIDE_AUTH_PROXY_HEADER:"x-forwarded-for"}, {GROUPRIDE_EMAIL_MODE:"smtp"},
  ]) expect(()=>authConfig({...env,...change})).toThrow();
  expect(authConfig({GROUPRIDE_EMAIL_MODE:"off",GROUPRIDE_AUTH_ORIGIN:"https://example.com"}).cookieName).toBe("__Host-groupride-session");
});

test("SMTP launch requires the same direct loopback origin as its listener", () => {
  const smtp = authConfig({...env,GROUPRIDE_EMAIL_MODE:"smtp",GROUPRIDE_SMTP_HOST:"mail.example.test",
    GROUPRIDE_SMTP_PORT:"465",GROUPRIDE_SMTP_TLS:"implicit",GROUPRIDE_SMTP_FROM:"sender@example.test",
    GROUPRIDE_SMTP_USER:"fictional",GROUPRIDE_SMTP_PASSWORD:"fixture-only"});
  const local=["next","start","--hostname","127.0.0.1"];
  expect(()=>assertAuthLaunch(smtp,local,"3100")).not.toThrow();
  expect(()=>assertAuthLaunch(smtp,local,"3101")).toThrow();
  expect(()=>assertAuthLaunch(smtp,["next","start","--hostname","0.0.0.0"],"3100")).toThrow();
  expect(()=>assertAuthLaunch({...smtp,origin:"http://localhost:3100"},local,"3100")).toThrow();
  expect(()=>assertAuthLaunch({...smtp,origin:"https://127.0.0.1:3100",secure:true},local,"3100")).toThrow();
});
