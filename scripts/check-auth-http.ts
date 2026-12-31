import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { loadEnvFile } from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, request as playwrightRequest, type BrowserContext, type Page } from "@playwright/test";
import { createPool } from "../src/db/pool.ts";
import { normalizeAddDriver, normalizeCreateTrip, requestFingerprint } from "../src/contracts/index.ts";
import { canonicalDataset } from "../src/db/dataset.ts";
import { runSetup } from "../src/db/setup.ts";
import { appRole, assertLocalTarget, testDatabase } from "../src/db/local-target.ts";

import { fillDeparture } from "../tests/e2e/departure.ts";

const origin = "http://127.0.0.1:3103";

async function checkTripAuthorization(
  tripId: string, inviteId: string, organizer: Record<string,string>, other: Record<string,string>,
) {
  const trip = "/api/trips/" + tripId;
  const fake = randomUUID();
  const newTrip = {name:"Matrix fixture",destinationLabel:"Union",departAt:"2028-01-01T12:00:00Z"};
  const driver = {name:"Matrix driver",zoneId:"east",seatCapacity:2};
  const passenger = {name:"Matrix passenger",zoneId:"north"};
  const operations = [
    ["GET",trip], ["DELETE",trip,{}], ["PATCH",trip,{name:newTrip.name,departAt:newTrip.departAt,baseDetailsVersion:0}],
    ["POST",trip+"/expiry",{}], ["POST",trip+"/claim",{}],
    ["POST",trip+"/drivers",driver], ["POST",trip+"/requests",passenger],
    ["PATCH",trip+"/drivers/"+fake,{baseVersion:0,seatCapacity:1}],
    ["PATCH",trip+"/requests/"+fake,{baseVersion:0,active:false}],
    ["POST",trip+"/match/preview",{}],
    ["GET",trip+"/match/preview?previewId="+fake],
    ["POST",trip+"/match/edit",{baseVersion:0,previewId:fake,passengerId:fake,driverId:null}],
    ["POST",trip+"/match/participants",{baseVersion:0,exclusions:{driverIds:[],passengerIds:[]}}],
    ["POST",trip+"/match/reopen",{baseVersion:0}],
    ["POST",trip+"/match/commit",{previewId:fake}], ["POST",trip+"/match/clear",{baseVersion:0}],
    ["POST","/api/locations/search",{query:"Union",purpose:"pickup",tripId}],
  ] as const;
  const protocol={"X-GroupRide-Protocol":"2"};
  const legacy={...protocol,"X-GroupRide-Scope":"legacy"};
  async function send(method:string, route:string, body?:unknown, identity:Record<string,string>={},key=randomUUID()) {
    const response=await fetch(origin+route,{method,headers:{
      Origin:origin,"Content-Type":"application/json","Idempotency-Key":key,...identity,
    },...(body===undefined?{}:{body:JSON.stringify(body)})});
    if (response.status === 426) assert.equal(response.headers.get("set-cookie"), null);
    return {status:response.status,body:await response.json(),replayed:response.headers.get("idempotency-replayed")};
  }
  for (const [method,route,body] of operations) {
    for (const [identity,status] of [[{},426],[protocol,401],[legacy,401],[other,404]] as const) {
      const result=await send(method,route,body,identity);
      assert.equal(result.status,status,`${method} ${route}`);
      assert.equal(result.body.operation,undefined);
    }
  }
  assert.equal((await send("GET","/api/trips",undefined,protocol)).status,401);
  assert.equal((await send("POST","/api/trips",newTrip,protocol)).status,401);
  assert.equal((await send("POST","/api/locations/search",{query:"Union",purpose:"venue"},legacy)).status,401);
  assert.deepEqual((await send("GET","/api/trips",undefined,other)).body.trips,[]);
  assert.equal((await send("GET",trip,undefined,{...organizer,"X-GroupRide-Session":fake})).status,409);

  const driverKey=randomUUID();
  const staleOwner = {...organizer, "X-GroupRide-Protocol":"1"};
  const beforeStale = await send("GET",trip,undefined,organizer);
  assert.equal(beforeStale.status,200);
  const staleWrite = await send("POST",trip+"/drivers",driver,staleOwner,driverKey);
  assert.equal(staleWrite.status,426);
  assert.equal(staleWrite.body.operation,undefined);
  assert.deepEqual((await send("GET",trip,undefined,organizer)).body,beforeStale.body);
  const firstDenial=await send("POST",trip+"/drivers",driver,other,driverKey);
  assert.equal(firstDenial.status,404);
  assert.equal(firstDenial.body.operation,undefined);
  const admitted = await send("POST",trip+"/drivers",driver,organizer,driverKey);
  assert.equal(admitted.status,201);
  assert.notEqual(admitted.replayed,"true");
  const otherReplay=await send("POST",trip+"/drivers",driver,other,driverKey);
  assert.equal(otherReplay.status,404);
  assert.equal(otherReplay.body.operation,undefined);
  assert.equal((await send("POST",trip+"/drivers",driver,organizer,driverKey)).replayed,"true");
  assert.equal((await send("POST",trip+"/claim",{},organizer)).status,200);
  const details=await send("PATCH",trip,{name:newTrip.name,departAt:newTrip.departAt,baseDetailsVersion:0},organizer);
  assert.equal(details.status,200);
  assert.equal((await send("POST",trip+"/expiry",{},organizer)).status,200);

  const invite="/api/invites/"+inviteId;
  assert.equal((await send("POST",invite+"/search",{query:"Union",purpose:"pickup"})).status,422);
  const guestDriver=await send("POST",invite+"/drivers",driver);
  const guestPassenger=await send("POST",invite+"/requests",passenger,other);
  assert.equal(guestDriver.status,201);
  assert.equal(guestPassenger.status,201);
  const proof={role:"driver",token:guestDriver.body.leaveToken};
  for (const action of ["status","leave"]) {
    assert.equal((await send("POST",invite+"/"+action,{...proof,token:fake},organizer)).status,404);
    assert.equal((await send("POST",invite+"/"+action,proof)).status,200);
  }
  assert.equal((await send("POST",invite+"/place",{action:"use",secret:"a".repeat(64)},organizer)).status,404);
  assert.equal((await send("POST","/api/invites/"+fake+"/place",{action:"forget",secret:"a".repeat(64)})).status,200);
  assert.equal((await send("POST",invite+"/drivers",driver,{},driverKey)).status,404);
  const ownedPassenger=await send("POST",trip+"/requests",passenger,organizer);
  assert.equal(ownedPassenger.status,201);
  const roster=await send("GET",trip,undefined,organizer);
  assert.equal(roster.status,200);
  const originalDriver=(await send("POST",trip+"/drivers",driver,organizer,driverKey)).body.id;
  assert.equal((await send("PATCH",trip+"/drivers/"+originalDriver,{baseVersion:roster.body.version,seatCapacity:3},organizer)).status,200);
  const version=(await send("GET",trip,undefined,organizer)).body.version;
  assert.equal((await send("PATCH",trip+"/requests/"+ownedPassenger.body.id,{baseVersion:version,active:false},organizer)).status,200);
  const preview=await send("POST",trip+"/match/preview",{},organizer);
  assert.equal(preview.status,200);
  const restorePath=trip+"/match/preview?previewId="+preview.body.previewId;
  const restored=await send("GET",restorePath,undefined,organizer);
  assert.equal(restored.status,200);
  assert.deepEqual(restored.body,preview.body);
  assert.equal((await send("GET",restorePath,undefined,other)).status,404);
  assert.equal((await send("GET",restorePath,undefined,legacy)).status,401);
  assert.equal((await send("GET",restorePath,undefined,{...organizer,"X-GroupRide-Session":fake})).status,409);
  const deniedCachedPreview=await send("POST",trip+"/match/preview",{},other);
  assert.equal(deniedCachedPreview.status,404);
  assert.equal(deniedCachedPreview.body.previewId,undefined);
  assert.equal(deniedCachedPreview.body.operation,undefined);
  assert.equal((await send("POST",trip+"/match/preview",{},organizer)).body.previewId,preview.body.previewId);
  const selection={baseVersion:preview.body.baseVersion,exclusions:{driverIds:[],passengerIds:[]}};
  const rematch=await send("POST",trip+"/match/participants",selection,organizer);
  assert.equal(rematch.status,200);
  const edited=await send("POST",trip+"/match/edit",{
    baseVersion:preview.body.baseVersion,previewId:preview.body.previewId,passengerId:guestPassenger.body.id,driverId:null,
  },organizer);
  assert.equal(edited.status,200);
  const saved=await send("POST",trip+"/match/commit",{previewId:edited.body.previewId},organizer);
  assert.equal(saved.status,200);
  assert.equal((await send("GET",restorePath,undefined,organizer)).status,409);
  assert.equal((await send("GET",trip+"/match/preview?previewId="+edited.body.previewId,undefined,organizer)).status,409);
  const reopened=await send("POST",trip+"/match/reopen",{baseVersion:saved.body.mutationVersion},organizer);
  assert.equal(reopened.status,200);
  assert.equal((await send("POST",trip+"/match/clear",{baseVersion:saved.body.mutationVersion},organizer)).status,200);

  const venue=await send("POST","/api/locations/search",{query:"Event Hall",purpose:"venue"},other);
  assert.equal(venue.status,200);
  const created=await send("POST","/api/trips",{
    name:"Address matrix fixture",locationMode:"address",departAt:newTrip.departAt,
    venueSelectionToken:venue.body.suggestions.find((item:{selectable:boolean})=>item.selectable).token,
  },other);
  assert.equal(created.status,201);
  const addressId=created.body.id;
  const address=(await send("GET","/api/trips/"+addressId,undefined,other)).body;
  assert.equal((await send("POST","/api/locations/search",{query:"Pickup Alpha",purpose:"pickup",tripId:addressId},other)).status,200);
  for (const [identity,status] of [[other,200],[organizer,404]] as const) {
    const startSearch=await send("POST","/api/locations/search",{
      query:"Pickup Alpha",purpose:"driver_start",tripId:addressId,
    },identity);
    assert.equal(startSearch.status,status);
  }
  const addressInvite="/api/invites/"+address.inviteId;
  const search=await send("POST",addressInvite+"/search",{query:"Pickup Alpha",purpose:"pickup"});
  assert.equal(search.status,200);
  const secret=randomBytes(32).toString("hex");
  const passHash=createHash("sha256").update(secret).digest("hex");
  const pickupSelectionToken=search.body.suggestions.find((item:{selectable:boolean})=>item.selectable).token;
  const optedIn=await send("POST",addressInvite+"/requests",{name:"Pickup guest",pickupSelectionToken,passHash});
  assert.equal(optedIn.status,201);
  assert.equal(optedIn.body.passSaved,true);
  assert.equal((await send("POST",addressInvite+"/place",{action:"use",secret})).status,200);
  assert.equal((await send("POST",addressInvite+"/place",{action:"forget",secret})).status,200);
  assert.equal((await send("POST",addressInvite+"/place",{action:"use",secret})).status,404);
  console.log(`HTTP authorization matrix: ${operations.length} organizer routes checked for stale, signed-out, legacy and other-organizer access, plus receipt and independent invite checks.`);
}

async function codeFromForm(page: Page, localDir: string, email: string) {
  await page.getByLabel("Email address").fill(email);
  const issued = page.waitForResponse(response => response.url().endsWith("/api/auth/email/request"));
  await page.getByRole("button", { name: "Email a code" }).click();
  const response = await issued;
  assert.equal(response.status(), 202);
  const { label } = await response.json();
  const mail = JSON.parse(await readFile(path.join(localDir, "test-auth-mail", label + ".json"), "utf8"));
  assert.equal(mail.recipient, email);
  await page.getByLabel("Verification code").fill(mail.code);
}

async function verifyFromForm(page: Page, path: string) {
  await page.getByRole("button", { name: "Verify code" }).click();
  await page.waitForURL(origin + path);
}

// Hold the actual decoded response inside the old document. Aborting the
// network after a switch cannot prevent this continuation from running.
async function holdReply(page: Page, path: string, trigger: () => Promise<unknown>) {
  await page.evaluate(path => {
    const original = Response.prototype.json;
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    Response.prototype.json = async function () {
      const body = await original.call(this);
      if (this.url && new URL(this.url).pathname === path) {
        Response.prototype.json = original;
        Object.assign(window, { held: this.status, release });
        await gate;
      }
      return body;
    };
  }, path);
  await trigger();
  await page.waitForFunction(() => "held" in window);
  const status = await page.evaluate(() => (window as Window & { held?: number }).held);
  assert.ok(status && status >= 200 && status < 300, path);
}

async function checkOrganizerBrowser(context: BrowserContext, page: Page, localDir: string, setupUrl: string, legacyTrip: string) {
  const pendingKey = "groupride.pending.v1";
  const owner = "browser-organizer@example.test";
  const contender = await context.newPage();
  await page.goto(origin + "/sign-in");
  await contender.goto(origin + "/sign-in");
  await codeFromForm(page, localDir, owner);
  await codeFromForm(contender, localDir, "queued-organizer@example.test");
  // Queue both real form submissions before either changes the shared marker.
  const blocker = await context.newPage();
  await blocker.goto(origin);
  await blocker.evaluate(() => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    Object.assign(window, { releaseAuthProbe: release });
    return new Promise<void>(resolve => {
      void navigator.locks.request("groupride.authentication", async () => { resolve(); await gate; });
    });
  });
  let dispatchedBySecond = 0;
  contender.on("request", request => { if (request.url().endsWith("/api/auth/email/verify")) dispatchedBySecond++; });
  try {
    await page.getByRole("button", { name: "Verify code" }).click();
    await blocker.waitForFunction(async () => (await navigator.locks.query()).pending?.filter(lock => lock.name === "groupride.authentication").length === 1);
    await contender.getByRole("button", { name: "Verify code" }).click();
    await blocker.waitForFunction(async () => (await navigator.locks.query()).pending?.filter(lock => lock.name === "groupride.authentication").length === 2);
    assert.equal(dispatchedBySecond, 0);
  } finally {
    await blocker.evaluate(() => (window as unknown as { releaseAuthProbe: () => void }).releaseAuthProbe());
    await blocker.close();
  }
  await page.waitForURL(origin + "/my-trips");
  await contender.getByRole("alert").filter({ hasText: /browser session changed/i }).waitFor();
  assert.equal(dispatchedBySecond, 0);
  await contender.getByRole("link", { name: "Continue to My Trips" }).waitFor();
  assert.equal(await contender.getByLabel("Email address").count(), 0);
  assert.equal(await contender.getByRole("heading", { name: "Organizer profile" }).count(), 0);
  assert.equal(await contender.getByLabel("Verification code").count(), 0);
  assert.equal(await contender.getByText("queued-organizer@example.test").count(), 0);
  await contender.close();
  await page.getByText("You have no active trips.").waitFor();
  await page.getByRole("button", { name: "Create trip" }).click();
  await page.getByLabel("Trip name").fill("Browser-owned trip");
  await page.getByLabel("Destination").fill("Fictional venue");
  await fillDeparture(page, "2028-05-01", "10:00");
  await page.getByRole("dialog").getByRole("button", { name: "Create trip", exact: true }).click();
  await page.waitForURL(/\/trips\/[0-9a-f-]+$/);
  const ownedPath = new URL(page.url()).pathname;
  await page.getByRole("heading", { name: "Browser-owned trip" }).waitFor();

  // Lose a committed change acknowledgment, then switch to another organizer.
  await page.route("**/api" + ownedPath + "/drivers", async route => {
    const applied = await route.fetch();
    assert.equal(applied.status(), 201);
    await route.fulfill({ status: 503, json: { error: { code: "DATABASE_UNAVAILABLE" } } });
  }, { times: 1 });
  await page.getByLabel("Driver name").fill("Recovery driver");
  await page.getByLabel("Driver zone").selectOption("north");
  await page.getByRole("button", { name: "Add driver" }).click();
  await page.getByText("Outcome unknown. Retry the same operation.").waitFor();
  const slot = await page.evaluate(key => JSON.parse(sessionStorage.getItem(key) ?? "null"), pendingKey);
  assert.equal(slot.version, 2);
  assert.equal(slot.scope, "organizer");
  assert.ok(slot.organizerId);
  const observer = await context.newPage();
  await observer.goto(origin + "/my-trips");
  await observer.getByRole("link", { name: "Manage Browser-owned trip" }).waitFor();
  const history = await context.newPage();
  await history.goto(origin + "/my-trips");
  await history.getByRole("link", { name: "Manage Browser-owned trip" }).waitFor();
  await history.goto("about:blank");
  const draft = await context.newPage();
  await draft.goto(origin + ownedPath);
  await draft.getByRole("button", { name: "Preview", exact: true }).click();
  await draft.getByTestId("preview-ready").waitFor();
  await draft.getByRole("button", { name: "Organizer account" }).click();
  await draft.getByRole("button", { name: "View profile" }).click();
  await draft.waitForURL(origin + "/sign-in?view=profile");
  const poll = await context.newPage();
  await poll.goto(origin + ownedPath);
  await poll.getByRole("heading", {name:"Browser-owned trip"}).waitFor();
  await holdReply(poll, "/api" + ownedPath, () => poll.evaluate(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  }));
  const preview = await context.newPage();
  await preview.goto(origin + ownedPath);
  await holdReply(preview, "/api" + ownedPath + "/match/preview",
    () => preview.getByRole("button", { name: "Preview", exact: true }).click());
  const search = await context.newPage();
  await search.goto(origin + "/create");
  await search.getByLabel("Trip type").selectOption("address");
  await holdReply(search, "/api/locations/search",
    () => search.getByRole("combobox", { name: "Venue" }).fill("event hall"));
  await holdReply(page, "/api" + ownedPath + "/drivers",
    () => page.getByRole("button", { name: "Retry", exact: true }).click());
  const switcher = await context.newPage();
  await switcher.goto(origin + "/sign-in?view=profile");
  await codeFromForm(switcher, localDir, "browser-switch@example.test");
  await verifyFromForm(switcher, "/my-trips");
  await switcher.close();
  for (const tab of [page, preview, search, poll]) {
    await tab.getByRole("heading", { name: "Organizer account changed" }).waitFor();
    await tab.evaluate(async () => {
      (window as unknown as { release: () => void }).release();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    assert.equal(await tab.getByTestId("preview-ready").count(), 0);
    assert.equal(await tab.getByRole("option").count(), 0);
    assert.equal(await tab.getByText("Recovery driver").count(), 0);
  }
  await preview.close();
  await search.close();
  await poll.close();
  await draft.goBack();
  const accountChanged = draft.getByRole("heading", { name: "Organizer account changed" });
  const deniedTrip = draft.getByText("Could not load the current trip.");
  await accountChanged.or(deniedTrip).waitFor();
  assert.equal(await draft.getByTestId("preview-ready").count(), 0);
  assert.equal(await draft.getByText("Recovery driver").count(), 0);
  await draft.close();
  // This entry was created before the account change. A restored document
  // may require explicit confirmation, while a new document loads the new list.
  await history.goBack();
  const changed = history.getByRole("button", { name: "Continue with current account" });
  const empty = history.getByText("You have no active trips.");
  await changed.or(empty).waitFor();
  if (await changed.isVisible()) await changed.click();
  await empty.waitFor();
  assert.equal(await history.getByText("Browser-owned trip").count(), 0);
  await history.goForward();
  assert.equal(history.url(), "about:blank");
  await history.close();
  assert.deepEqual(await page.evaluate(key => JSON.parse(sessionStorage.getItem(key) ?? "null"), pendingKey), slot);
  await page.getByRole("button", { name: "Continue with current account" }).click();
  await page.getByText("Could not load the current trip.").waitFor();
  await page.goto(origin + "/my-trips");
  await page.getByText("You have no active trips.").waitFor();
  await page.goBack();
  await page.getByText("Could not load the current trip.").waitFor();
  await page.goForward();
  await page.getByText("You have no active trips.").waitFor();
  await page.goBack();
  await page.getByText("Could not load the current trip.").waitFor();
  console.log("Account switch blocked delayed retry, poll, preview and search replies and preserved the pending operation through history navigation.");
  await observer.getByRole("heading", { name: "Organizer account changed" }).waitFor();
  assert.equal(await observer.getByRole("link", { name: "Manage Browser-owned trip" }).count(), 0);
  await observer.getByRole("button", { name: "Continue with current account" }).click();
  await observer.getByText("You have no active trips.").waitFor();
  assert.equal(await page.getByText("Recovery driver").count(), 0);
  assert.equal(await page.getByRole("button", { name: "Retry", exact: true }).count(), 0);
  assert.deepEqual(await page.evaluate(key => JSON.parse(sessionStorage.getItem(key) ?? "null"), pendingKey), slot);
  await observer.close();

  // Advance the fixture's code-send window without a real one-minute delay.
  const setup = createPool(setupUrl, 1);
  try { await setup.query("UPDATE organizer_auth_attempts SET occurred_at=occurred_at-interval '61 seconds'"); }
  finally { await setup.end(); }
  await page.getByRole("button", { name: "Organizer account" }).click();
  page.once("dialog", dialog => void dialog.dismiss());
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  assert.deepEqual(await page.evaluate(key => JSON.parse(sessionStorage.getItem(key) ?? "null"), pendingKey), slot);
  await page.getByRole("button", { name: "View profile" }).waitFor();
  await page.getByRole("button", { name: "View profile" }).click();
  await page.waitForURL(origin + "/sign-in?view=profile");
  await codeFromForm(page, localDir, owner);
  await verifyFromForm(page, ownedPath);
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await page.getByRole("button", { name: "Retry", exact: true }).waitFor({ state: "hidden" });
  await page.getByText("Recovery driver", { exact: true }).waitFor();
  assert.equal(await page.evaluate(key => sessionStorage.getItem(key), pendingKey), null);
  await page.goBack();
  await page.waitForURL(origin + "/my-trips");
  await page.getByRole("link", { name: "Manage Browser-owned trip" }).waitFor();
  await page.goForward();
  await page.waitForURL(origin + ownedPath);
  await page.getByText("Recovery driver", { exact: true }).waitFor();

  await page.goto(origin + "/trips/" + legacyTrip);
  await page.getByRole("button", { name: "Claim trip", exact: true }).waitFor();
  page.once("dialog", dialog => void dialog.accept());
  await page.getByRole("button", { name: "Claim trip", exact: true }).click();
  await page.getByRole("button", { name: "Claim trip", exact: true }).waitFor({ state: "hidden" });
  await page.goto(origin + "/my-trips");
  await page.getByRole("link", { name: "Manage Browser-owned trip" }).waitFor();
  assert.equal(await page.getByRole("link", { name: /^Manage / }).count(), 2);
  await checkReviewCorrections(page, setupUrl, ownedPath.split("/").pop()!);
  console.log("Organizer browser forms: serialized simultaneous sign-in, created and claimed trips, switched accounts with a pending write, and recovered it after reauthentication.");
}

async function checkReviewCorrections(page: Page, setupUrl: string, ownedTrip: string) {
  const pendingKey = "groupride.pending.v1";
  const setup = createPool(setupUrl, 1);
  try {
    const instance = await page.evaluate(() => JSON.parse(localStorage.getItem("groupride.organizer")!).instance);
    const idle = async () => (await setup.query<{idle_expires_at: Date}>(
      "SELECT idle_expires_at FROM organizer_sessions WHERE id=$1", [instance],
    )).rows[0].idle_expires_at.getTime();
    const shorten = async () => {
      await setup.query("UPDATE organizer_sessions SET idle_expires_at=clock_timestamp()+interval '1 day' WHERE id=$1", [instance]);
      return idle();
    };
    const activity = () => page.waitForResponse(r => r.url().endsWith("/api/auth/activity") && r.ok());
    const ownedPath = "/trips/" + ownedTrip;
    let before = await shorten();
    await page.goto(origin + "/trips/" + randomUUID());
    await page.getByText("Could not load the current trip.").waitFor();
    assert.equal(await idle(), before);

    let renewed = activity();
    await page.goto(origin + "/my-trips");
    await renewed;
    assert.ok(await idle() > before);
    before = await shorten();
    renewed = activity();
    await page.goto(origin + ownedPath);
    await renewed;
    assert.ok(await idle() > before);
    before = await shorten();
    // A real two-second dashboard poll completes without renewal.
    await page.waitForResponse(r => r.url() === origin + "/api" + ownedPath && r.request().method() === "GET" && r.ok());
    assert.equal(await idle(), before);
    renewed = activity();
    await page.getByRole("button", {name:"Extend by 24 hours"}).click();
    await renewed;
    assert.ok(await idle() > before);

    // Recover a never-sent v1 write on unclaimed and already purged trips,
    // and an owner-bound adoption on the claimed trip.
    for (const kind of ["legacy", "expired", "owned"] as const) {
      const id = kind === "owned" ? ownedTrip : (await setup.query<{id:string}>(
        "INSERT INTO trips(name,destination_label,depart_at) VALUES ('Recovery fixture','Union','2099-01-01Z') RETURNING id",
      )).rows[0].id;
      const route = "/api/trips/" + id + "/drivers";
      const op = { key: randomUUID(), method: "POST", canonicalRoute: route, tripId: id,
        normalizedBody: { name: "Earlier " + kind + " driver", zoneId: "east", seatCapacity: 1 } };
      if (kind === "expired") {
        await setup.query("UPDATE trips SET expires_at=clock_timestamp()-interval '1 second' WHERE id=$1", [id]);
        await setup.query("SELECT purge_expired_trips()");
      }
      await page.evaluate(({pendingKey,op}) => sessionStorage.setItem(pendingKey, JSON.stringify(op)), {pendingKey,op});
      await page.goto(origin + "/trips/" + id);
      await page.getByRole("button",{name:"Retry",exact:true}).waitFor();
      if (kind === "owned") await page.getByRole("heading",{name:"Browser-owned trip"}).waitFor();
      const baseline = await shorten();
      const checked = page.waitForResponse(r => r.url() === origin + route && r.status() === 409);
      await page.getByRole("button",{name:"Retry",exact:true}).click();
      assert.equal((await (await checked).json()).error.code,"NO_RECEIPT");
      await page.getByRole("button",{name:"Apply earlier change"}).waitFor();
      await page.getByText(op.normalizedBody.name,{exact:false}).first().waitFor();
      assert.equal(await idle(),baseline);
      page.once("dialog",dialog=>void dialog.accept());
      const completed = page.waitForResponse(r=>r.url()===origin+route && [201,410].includes(r.status()));
      await page.getByRole("button",{name:"Apply earlier change"}).click();
      const result = await completed;
      assert.equal(result.status(),kind==="expired"?410:201);
      assert.deepEqual((await result.json()).operation,{key:op.key,outcome:kind==="expired"?"expired":"applied"});
      await page.getByRole("button",{name:"Retry",exact:true}).waitFor({state:"hidden"});
      assert.equal(await page.evaluate(key=>sessionStorage.getItem(key),pendingKey),null);
      assert.equal(await idle(),baseline);
    }
    // A recovered create redirects to its trip automatically. That redirect
    // must not turn receipt recovery into an idle-session renewal.
    const user = (await setup.query<{user_id:string}>("SELECT user_id FROM organizer_sessions WHERE id=$1",[instance])).rows[0].user_id;
    const create = {key:randomUUID(),method:"POST",canonicalRoute:"/api/trips",tripId:null,
      normalizedBody:{name:"Recovered creation",destinationLabel:"Union",departAt:"2099-01-01T12:00:00Z"}};
    const created = await page.request.post(origin + "/api/trips",{
      headers:{Origin:origin,"X-GroupRide-Protocol":"2","X-GroupRide-Session":instance,"X-GroupRide-Organizer":user,
        "Idempotency-Key":create.key},data:create.normalizedBody,
    });
    assert.equal(created.status(),201);
    const createdId = (await created.json()).id;
    await page.evaluate(({pendingKey,create,user})=>sessionStorage.setItem(pendingKey,
      JSON.stringify({version:2,scope:"organizer",organizerId:user,operation:create})),{pendingKey,create,user});
    const recoveryDeadline = await shorten();
    await page.goto(origin + "/create");
    await page.getByRole("button",{name:"Retry creation"}).click();
    await page.waitForURL(origin+"/trips/"+createdId);
    await page.getByRole("heading",{name:"Recovered creation"}).waitFor();
    assert.equal(await idle(),recoveryDeadline);

    const malformed = JSON.stringify({key:randomUUID(),method:"POST",canonicalRoute:"/api/trips",tripId:null,normalizedBody:{}});
    await page.evaluate(({pendingKey,malformed})=>sessionStorage.setItem(pendingKey,malformed),{pendingKey,malformed});
    await page.goto(origin + "/create");
    await page.getByRole("alert").filter({hasText:"unreadable operation"}).waitFor();
    assert.equal(await page.evaluate(key=>sessionStorage.getItem(key),pendingKey),malformed);
    assert.equal(await page.getByRole("button",{name:"Check earlier creation"}).count(),0);
    await page.evaluate(key=>sessionStorage.removeItem(key),pendingKey);
    console.log("ISSUE-198/200/201: authorized legacy, expired and owned recovery; deliberate activity deadlines; malformed legacy bytes preserved.");
  } finally { await setup.end(); }
}

async function checkLateCookie(context: BrowserContext, current: Page, localDir: string) {
  const abandoned = await context.newPage();
  await abandoned.goto(origin + "/sign-in");
  await codeFromForm(abandoned, localDir, "abandoned-organizer@example.test");
  const wire = await playwrightRequest.newContext({ baseURL: origin, extraHTTPHeaders: { Origin: origin } });
  let queue!: (headers: Record<string, string>) => void;
  let failed!: (error: unknown) => void;
  const withheld = new Promise<Record<string, string>>((resolve, reject) => { queue = resolve; failed = reject; });
  try {
    await abandoned.route("**/api/auth/email/verify", async route => {
      try {
        const response = await wire.post("/api/auth/email/verify", { data: route.request().postDataJSON() });
        assert.equal(response.status(), 200);
        assert.ok(response.headers()["set-cookie"]);
        queue(response.headers());
        // The originating page remains in its auth transition until it closes.
      } catch (error) { failed(error); }
    }, { times: 1 });
    await abandoned.getByRole("button", { name: "Verify code" }).click();
    const headers = await withheld;
    await abandoned.close();

    await current.goto(origin + "/sign-in");
    await codeFromForm(current, localDir, "post-abandonment@example.test");
    await verifyFromForm(current, "/my-trips");
    await current.getByText("You have no active trips.").waitFor();

    // Deliver the first response's actual cookie headers last. The second
    // account's marker must never open a view under the late session.
    await current.route("**/test-late-auth-response", route => route.fulfill({
      status: 200, headers: { "Set-Cookie": headers["set-cookie"], "Cache-Control": "no-store" }, body: "",
    }), { times: 1 });
    await current.evaluate(() => fetch("/test-late-auth-response", { method: "POST" }));
    await current.reload();
    await current.getByRole("heading", { name: "Check your browser session" }).waitFor();
    assert.equal(await current.getByText("You have no active trips.").count(), 0);
    assert.equal(await current.getByRole("link", { name: /^Manage / }).count(), 0);
    await current.getByRole("button", { name: "Continue to sign-in" }).click();
    await current.waitForURL(origin + "/sign-in");
    const cleared = current.waitForResponse(r=>r.url().endsWith("/api/auth/sign-out") && r.status()===204);
    const signedOut = current.waitForEvent("framenavigated", frame => frame === current.mainFrame());
    await current.getByRole("button", { name: "Sign out of this browser" }).click();
    await cleared;
    await signedOut;
    await current.getByRole("button", { name: "Email a code" }).waitFor();
    await current.waitForFunction(()=> { const m=JSON.parse(localStorage.getItem("groupride.organizer")??"null"); return m?.instance===null && !m.pending; });
    console.log("A committed verification response delivered out of order after tab abandonment masked My Trips until explicit session recovery.");
  } finally {
    if (!abandoned.isClosed()) await abandoned.close();
    await wire.dispose();
  }
}

async function checkVerifyReadback(page: Page, localDir: string) {
  for (const applyCookie of [false, true]) {
    await page.goto(origin + "/sign-in");
    await codeFromForm(page, localDir, applyCookie ? "received-cookie@example.test" : "missing-cookie@example.test");
    const wire = await playwrightRequest.newContext({ baseURL: origin, extraHTTPHeaders: { Origin: origin } });
    try {
      await page.route("**/api/auth/email/verify", async route => {
        const reply = await wire.post("/api/auth/email/verify", { data: route.request().postDataJSON() });
        assert.equal(reply.status(), 200);
        if (applyCookie) {
          await route.fulfill({ status: 503, headers: { "Set-Cookie": reply.headers()["set-cookie"] }, json: {} });
        } else {
          await route.abort();
        }
      }, { times: 1 });
      await page.getByRole("button", { name: "Verify code" }).click();
      if (applyCookie) {
        await page.waitForURL(origin + "/my-trips");
        await page.getByText("You have no active trips.").waitFor();
      } else {
        await page.getByRole("alert").filter({ hasText: "Request a fresh code." }).waitFor();
        await page.getByRole("button", { name: "Email a code" }).waitFor();
      }
    } finally {
      await wire.dispose();
    }
  }
}

async function checkLateLogout(context: BrowserContext, current: Page, localDir: string) {
  const abandoned = await context.newPage();
  await abandoned.goto(origin + "/sign-in?view=profile");
  const wire = await playwrightRequest.newContext({ baseURL: origin, extraHTTPHeaders: { Origin: origin } });
  let deliver!: (header: string) => void;
  let fail!: (error: unknown) => void;
  const withheld = new Promise<string>((resolve, reject) => { deliver = resolve; fail = reject; });
  try {
    await abandoned.route("**/api/auth/sign-out-all", async route => {
      try {
        const requestHeaders = await route.request().allHeaders();
        const reply = await wire.post("/api/auth/sign-out-all", {
          headers: { Cookie: requestHeaders.cookie }, data: route.request().postDataJSON(),
        });
        assert.equal(reply.status(), 204);
        const clear = reply.headers()["set-cookie"];
        assert.match(clear, /Max-Age=0/);
        deliver(clear);
      } catch (error) { fail(error); }
    }, { times: 1 });
    abandoned.once("dialog", dialog => void dialog.accept());
    await abandoned.getByRole("button", { name: "Sign out all browsers" }).click();
    const clear = await withheld;
    await abandoned.close();

    await current.goto(origin + "/sign-in");
    await codeFromForm(current, localDir, "after-late-logout@example.test");
    await verifyFromForm(current, "/my-trips");
    await current.getByText("You have no active trips.").waitFor();
    await current.route("**/test-late-logout-response", route => route.fulfill({
      status: 204, headers: { "Set-Cookie": clear, "Cache-Control": "no-store" },
    }), { times: 1 });
    await current.evaluate(() => fetch("/test-late-logout-response", { method: "POST" }));
    await current.reload();
    await current.getByRole("button", { name: "Sign in to see your trips" }).waitFor();
    assert.equal(await current.getByText("You have no active trips.").count(), 0);
    console.log("A delayed all-browser logout clear after a new login required reauthentication.");
  } finally {
    if (!abandoned.isClosed()) await abandoned.close();
    await wire.dispose();
  }
}

async function checkAdmissionAndExpiry(page: Page, setupUrl: string, localDir: string) {
  const pool = createPool(setupUrl, 1);
  const client = await playwrightRequest.newContext({baseURL:origin, extraHTTPHeaders:{Origin:origin}});
  try {
    const instance = await page.evaluate(() => JSON.parse(localStorage.getItem("groupride.organizer")!).instance);
    const owner = (await pool.query("SELECT user_id FROM organizer_sessions WHERE id=$1",[instance])).rows[0];
    const session = () => page.request.get(origin + "/api/auth/session", {headers:{"X-GroupRide-Session":instance}});
    assert.equal((await (await session()).json()).user.id,owner.user_id);
    const marker = await page.evaluate(() => {
      const saved = localStorage.getItem("groupride.organizer");
      localStorage.removeItem("groupride.organizer");
      return saved;
    });
    assert.ok(marker);
    await page.reload();
    await page.getByRole("heading", {name:"Check your browser session"}).waitFor();
    assert.equal(await page.getByRole("heading", {name:"My Trips"}).count(),0);
    await page.evaluate(saved => localStorage.setItem("groupride.organizer",saved),marker);
    await page.reload();
    await page.getByText("You have no active trips.").waitFor();
    await pool.query(`UPDATE organizer_sessions SET issued_at=now()-interval '30 days',
      last_activity_at=now()-interval '30 days', idle_expires_at=now(), absolute_expires_at=now()+interval '60 days'
      WHERE id=$1`,[instance]);
    assert.deepEqual(await (await session()).json(),{user:null});
    await page.reload();
    await page.getByRole("button",{name:"Sign in to see your trips"}).waitFor();

    // Isolate a fresh source window without removing any challenge or identity.
    await pool.query("UPDATE organizer_auth_attempts SET occurred_at=occurred_at-interval '2 hours'");
    const issue = (email:string) => client.post("/api/auth/email/request",{data:{email,expectedInstance:null}});
    const known = await issue("WRONG-CODE-RETRY@example.test");
    const alias = "wrong-code-retry+alias@example.test";
    const fresh = await issue(alias);
    assert.equal(known.status(),202);
    assert.equal(fresh.status(),202);
    const challenge = await fresh.json();
    assert.deepEqual(Object.keys(await known.json()).sort(),Object.keys(challenge).sort());
    const mail = JSON.parse(await readFile(path.join(localDir,"test-auth-mail",challenge.label+".json"),"utf8"));
    assert.equal(mail.recipient,alias);
    const login = await client.post("/api/auth/email/verify",{data:{
      email:alias,challengeId:challenge.challengeId,code:mail.code,expectedInstance:null,attemptId:randomUUID(),
    }});
    assert.equal(login.status(),200);
    assert.notEqual((await login.json()).user.id,owner.user_id);
    // Two admitted requests plus 18 malformed attempts fill the one local source.
    for (let i=1;i<=19;i++) {
      const response = await client.post("/api/auth/email/request", {
        headers:{"X-Forwarded-For":i%2 ? "192.0.2."+i : "::ffff:192.0.2."+i}, data:{},
      });
      assert.equal(response.status(),i===19 ? 429 : 400);
      if(i===19) assert.ok(Number(response.headers()["retry-after"])>0);
    }
    console.log("Marker loss, day-30 expiry, plus-alias separation, generic challenge responses and shared source limits passed.");
  } finally { await client.dispose(); await pool.end(); }
}

async function main() {
  if (existsSync(".env")) loadEnvFile();
  const setupUrl = process.env.TEST_SETUP_DATABASE_URL!;
  const url = process.env.TEST_DATABASE_URL!;
  assertLocalTarget(url, testDatabase, appRole);
  const legacyTrip = await runSetup(setupUrl, testDatabase, "reset");
  assert.ok(legacyTrip);
  const oldKey = randomUUID();
  const oldBody = normalizeCreateTrip({name:"Earlier creation",destinationLabel:"Union",departAt:"2028-01-01T12:00:00Z"});
  const guestKey = randomUUID();
  const guestBody = normalizeAddDriver({name:"Earlier guest",zoneId:"east",seatCapacity:1},
    new Set(canonicalDataset.zones.map(zone=>zone.id)));
  const setup = createPool(setupUrl, 1);
  let guestTrip: {id:string;invite_id:string};
  try {
    await setup.query(`INSERT INTO mutation_receipts(request_key,request_fingerprint,outcome,http_status,response_json,trip_id)
      VALUES ($1,$2,'applied',201,$3,$4)`,[oldKey,requestFingerprint("POST","/api/trips",oldBody),
      JSON.stringify({id:legacyTrip,mutationVersion:0,operation:{key:oldKey,outcome:"applied"}}),legacyTrip]);
    guestTrip=(await setup.query<{id:string;invite_id:string}>(
      "INSERT INTO trips(name,destination_label,depart_at) VALUES ('Earlier guest trip','Union',now()) RETURNING id,invite_id"
    )).rows[0];
    await setup.query(`INSERT INTO mutation_receipts(request_key,request_fingerprint,outcome,http_status,response_json,payload_state)
      VALUES ($1,$2,'not_applied',422,'null'::jsonb,'redacted')`,
      [guestKey,requestFingerprint("POST",`/api/invites/${guestTrip.invite_id}/drivers`,guestBody)]);
  } finally { await setup.end(); }
  const localDir = await mkdtemp(path.join(tmpdir(),"groupride-auth-http-"));
  const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
  const args = [next,"start","--hostname","127.0.0.1","--port","3103"];
  const env = {...process.env,DATABASE_URL:url,GROUPRIDE_USE_TEST_DATABASE:"1",GROUPRIDE_LOCAL_DIR:localDir,
    GROUPRIDE_EMAIL_MODE:"fixture",GROUPRIDE_ADDRESS_PROVIDER:"fixture",GROUPRIDE_AUTH_ORIGIN:origin,GROUPRIDE_AUTH_FIXTURE_LOCAL:"1",
    GROUPRIDE_AUTH_KEY_VERSION:"1",GROUPRIDE_RATE_KEY_VERSION:"1",
    GROUPRIDE_AUTH_HMAC_KEY:randomBytes(32).toString("base64url"),GROUPRIDE_RATE_HMAC_KEY:randomBytes(32).toString("base64url"),NEXT_TELEMETRY_DISABLED:"1"};
  const wrongOrigin = spawn(process.execPath,args,{
    env:{...env,GROUPRIDE_EMAIL_MODE:"smtp",GROUPRIDE_AUTH_ORIGIN:"http://127.0.0.1:3104",
      GROUPRIDE_SMTP_HOST:"127.0.0.1",GROUPRIDE_SMTP_PORT:"465",GROUPRIDE_SMTP_TLS:"implicit",
      GROUPRIDE_SMTP_FROM:"sender@example.test",GROUPRIDE_SMTP_USER:"fictional",GROUPRIDE_SMTP_PASSWORD:"fixture-only"},
    stdio:["ignore","ignore","pipe"],
  });
  let startupError = "";
  wrongOrigin.stderr.on("data",chunk=>{startupError+=String(chunk);});
  const wrongExited = new Promise<number|null>(resolve=>wrongOrigin.once("exit",resolve));
  try {
    // Next can initialize instrumentation lazily on the first request.
    // Neither a successful readiness response nor a silent failure is accepted.
    for(let i=0;i<50;i++){
      if(wrongOrigin.exitCode!==null || startupError.includes("Enabled mail requires")) break;
      const response=await fetch(origin+"/api/health",{signal:AbortSignal.timeout(1000)}).catch(()=>undefined);
      assert.ok(!response?.ok,"Mismatched SMTP origin must never report ready");
      await delay(100);
    }
    assert.match(startupError,/Enabled mail requires an explicit production HTTP loopback bind and matching origin and port/);
    console.log("Production SMTP launch rejected a mismatched local origin.");
  } finally {
    if(wrongOrigin.exitCode===null && wrongOrigin.signalCode===null){wrongOrigin.kill("SIGKILL");await wrongExited;}
  }
  const audited = new Set<string>();
  function launch(addressProvider: "fixture" | "off" = "fixture") {
    const processHandle = spawn(process.execPath,args,{
      env:{...env,GROUPRIDE_ADDRESS_PROVIDER:addressProvider},stdio:["ignore","pipe","inherit"],
    });
    let output = "";
    processHandle.stdout.on("data", chunk => { output += String(chunk); });
    return { processHandle, output: () => output, exited: new Promise(resolve => processHandle.once("close", resolve)) };
  }
  async function ready(server: ReturnType<typeof launch>) {
    for (let i=0;i<100;i++) {
      if (server.processHandle.exitCode !== null) throw new Error("Auth server exited.");
      try { if ((await fetch(origin + "/api/health")).ok) return; } catch { /* wait for listener */ }
      await delay(100);
    }
    throw new Error("Auth server did not become ready.");
  }
  async function stop(server: ReturnType<typeof launch>) {
    server.processHandle.kill("SIGTERM");
    await Promise.race([server.exited, delay(5000)]);
    if (server.processHandle.exitCode === null && server.processHandle.signalCode === null) {
      server.processHandle.kill("SIGKILL");
      await server.exited;
    }
    const lines = server.output().split(/\r?\n/);
    for (const line of lines) {
      assert.ok(!/@example\.test|Bearer |Set-Cookie:|Idempotency-Key:|\/api\/trips\/[0-9a-f-]{36}/i.test(line),
        "Private information in server output");
      if (!line.startsWith("{")) continue;
      const row = JSON.parse(line);
      assert.deepEqual(Object.keys(row).sort(), ["event","eventId","reason","result","route","timestamp"]);
      assert.match(row.eventId,/^[a-f0-9-]{36}$/);
      assert.equal(new Date(row.timestamp).toISOString(),row.timestamp);
      assert.match(row.route,/^\/api\/(auth\/(email\/(request|verify)|sign-out(-all)?)|trips\/:tripId\/claim|:resource)$/);
      assert.ok(Number.isInteger(row.result) && row.result >= 200 && row.result < 600);
      assert.ok(["confirmed","rejected","unavailable-or-uncertain"].includes(row.reason));
      audited.add(row.event);
    }
  }
  let server = launch();
  try {
    await ready(server);
    const profile=path.join(localDir,"browser-profile");
    let context=await chromium.launchPersistentContext(profile,{headless:true});
    try {
      let page=await context.newPage();
      await page.goto(origin + "/create");
      assert.equal(await page.evaluate(()=>isSecureContext && !!navigator.locks),true);
      const pendingKey = "groupride.pending.v1";
      assert.equal(await page.getByRole("button", {name:"Create trip", exact:true}).count(), 0);
      assert.equal(await page.evaluate(key=>sessionStorage.getItem(key),pendingKey),null);
      await page.evaluate(({pendingKey,oldKey,oldBody})=>{
        sessionStorage.setItem(pendingKey,JSON.stringify({
          key:oldKey,method:"POST",canonicalRoute:"/api/trips",normalizedBody:oldBody,tripId:null,
        }));
      },{pendingKey,oldKey,oldBody});
      await page.reload();
      const recovered = page.waitForResponse(response=>response.url()===origin+"/api/trips" && response.request().method()==="POST");
      await page.getByRole("button",{name:"Check earlier creation"}).click();
      const old = await recovered;
      assert.equal(old.status(),201);
      assert.equal((await old.request().allHeaders())["x-groupride-recovery"],"probe");
      assert.equal(await old.headerValue("idempotency-replayed"),"true");
      await page.waitForURL(origin+"/trips/"+legacyTrip);
      assert.equal(await page.evaluate(key=>sessionStorage.getItem(key),pendingKey),null);
      await page.goto(origin + "/create");
      const unknownKey=randomUUID();
      await page.evaluate(({pendingKey,unknownKey,oldBody})=>{
        sessionStorage.setItem(pendingKey,JSON.stringify({
          key:unknownKey,method:"POST",canonicalRoute:"/api/trips",normalizedBody:oldBody,tripId:null,
        }));
      },{pendingKey,unknownKey,oldBody});
      await page.reload();
      await page.getByRole("button",{name:"Check earlier creation"}).click();
      await page.getByRole("alert").filter({hasText:"Its pending request is still saved"}).waitFor();
      assert.equal(await page.evaluate(key=>JSON.parse(sessionStorage.getItem(key)??"null")?.operation?.key,pendingKey),unknownKey);
      await page.evaluate(key=>sessionStorage.removeItem(key),pendingKey);
      await page.reload();
      console.log("Fresh creation leaves the slot empty; legacy probe clears a proven receipt and retains an unresolved one.");
      const blocked = await context.newPage();
      try {
        const raw = JSON.stringify({ key: oldKey, method: "POST", canonicalRoute: "/api/trips", normalizedBody: oldBody, tripId: null });
        let creationRequests = 0;
        blocked.on("request", request => {
          if (request.method() === "POST" && request.url() === origin + "/api/trips") creationRequests++;
        });
        // Session verification can mount CreateTrip after the load event. Seed
        // and intercept in one script before any application code can migrate.
        await blocked.addInitScript(({ key, raw }) => {
          sessionStorage.setItem(key, raw);
          const set = Storage.prototype.setItem;
          Storage.prototype.setItem = function(name, value) {
            if (this === sessionStorage && name === key) {
              if (JSON.parse(value).version === 2) set.call(this, "test.migrationAttempted", "yes");
              throw new DOMException("Test quota", "QuotaExceededError");
            }
            set.call(this, name, value);
          };
        }, { key: pendingKey, raw });
        await blocked.goto(origin + "/create");
        await blocked.getByRole("alert").filter({hasText:"Creation is blocked"}).waitFor();
        assert.equal(await blocked.evaluate(() => sessionStorage.getItem("test.migrationAttempted")), "yes");
        assert.equal(await blocked.evaluate(key => sessionStorage.getItem(key),pendingKey),raw);
        assert.equal(await blocked.getByRole("button",{name:"Check earlier creation"}).count(),0);
        assert.equal(creationRequests, 0);
      } finally { await blocked.close(); }
      console.log("A failed v1-to-v2 storage write retained the original request bytes and blocked dispatch.");
      const guestPage=await context.newPage();
      const guestUrl=origin+"/join#invite="+guestTrip.invite_id;
      const guestRoute=`/api/invites/${guestTrip.invite_id}/drivers`;
      await guestPage.goto(guestUrl);
      await guestPage.evaluate(({pendingKey,guestKey,guestBody,guestRoute})=>{
        sessionStorage.setItem(pendingKey,JSON.stringify({
          key:guestKey,method:"POST",canonicalRoute:guestRoute,normalizedBody:guestBody,tripId:null,
        }));
      },{pendingKey,guestKey,guestBody,guestRoute});
      await guestPage.reload();
      await guestPage.getByRole("button",{name:"Retry registration"}).waitFor();
      const expirySetup=createPool(setupUrl,1);
      try {
        await expirySetup.query("UPDATE trips SET expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",[guestTrip.id]);
        assert.equal((await expirySetup.query("SELECT purge_expired_trips() AS removed")).rows[0].removed,1);
      } finally {await expirySetup.end();}
      await guestPage.reload();
      await guestPage.getByRole("heading",{name:"Trip invitation unavailable"}).waitFor();
      const retried=guestPage.waitForResponse(response=>response.url()===origin+"/api/guest/drivers" && response.request().method()==="POST");
      await guestPage.getByRole("button",{name:"Retry registration"}).click();
      const expired=await retried;
      assert.equal(expired.status(),410);
      assert.deepEqual((await expired.json()).operation,{key:guestKey,outcome:"expired"});
      await guestPage.getByRole("button",{name:"Retry registration"}).waitFor({state:"hidden"});
      assert.equal(await guestPage.evaluate(key=>sessionStorage.getItem(key),pendingKey),null);
      await guestPage.close();
      console.log("Guest retry click released the historical pending slot after purge.");
      const peer=await context.newPage();
      await peer.goto(origin);
      // Hold the real origin-wide lock in one tab and observe the other tab
      // queued before releasing it. This exercises inter-tab lock semantics.
      await page.evaluate(()=>{
        let release!:()=>void;
        const gate=new Promise<void>(resolve=>{release=resolve;});
        Object.assign(window,{releaseAuthProbe:release});
        return new Promise<void>(resolve=>{
          void navigator.locks.request("auth-http-probe",async()=>{resolve();await gate;});
        });
      });
      const waiting=peer.evaluate(()=>navigator.locks.request("auth-http-probe",()=>true));
      await page.waitForFunction(async()=> (await navigator.locks.query()).pending?.some(lock=>lock.name==="auth-http-probe"));
      await page.evaluate(()=> (window as unknown as {releaseAuthProbe:()=>void}).releaseAuthProbe());
      assert.equal(await waiting,true);
      await peer.close();

      // Keep synthetic Origin rejection in the API client. All successful
      // sign-in/session transitions below use real in-page browser fetch.
      const email="http-check@example.test";
      const rejected=await context.request.post(origin+"/api/auth/email/request",{
        data:{email,expectedInstance:null},headers:{Origin:"https://untrusted.example"},
      });
      assert.equal(rejected.status(),403);
      const request=async(action:string,data?:unknown,headers:Record<string,string>={})=>{
        const observed=page.waitForResponse(response=>response.url()===origin+"/api/auth/"+action);
        const result=await page.evaluate(async ({action,data,headers})=>{
          const response=await fetch("/api/auth/"+action,{
            method:data===undefined?"GET":"POST",credentials:"same-origin",
            headers:{"Content-Type":"application/json",...headers},
            ...(data===undefined?{}:{body:JSON.stringify(data)}),
          });
          return {status:response.status,body:response.status===204?null:await response.json()};
        },{action,data,headers});
        const response=await observed;
        return {...result,cookie:await response.headerValue("set-cookie")};
      };
      const issued=await request("email/request",{email,expectedInstance:null});
      assert.equal(issued.status,202);
      assert.equal(issued.cookie,null);
      const challenge=issued.body as {challengeId:string;label:string};
      const mail=JSON.parse(await readFile(path.join(localDir,"test-auth-mail",challenge.label+".json"),"utf8")) as {code:string};
      const attemptId=randomUUID();
      const verified=await request("email/verify",{email,challengeId:challenge.challengeId,code:mail.code,expectedInstance:null,attemptId});
      assert.equal(verified.status,200);
      assert.match(verified.cookie??"",/HttpOnly/);
      assert.match(verified.cookie??"",/SameSite=Lax/);
      assert.match(verified.cookie??"",/Path=\//);
      assert.ok(!verified.cookie?.includes("Domain="));
      const session=verified.body as {instance:string;user:{id:string;email:string}};
      assert.equal(session.user.email,email);
      const probe=await request("session",undefined,{"X-GroupRide-Attempt":attemptId});
      assert.equal(probe.status,200);
      assert.equal(probe.cookie,null);
      assert.equal(probe.body.instance,session.instance);
      const stale=await request("sign-out-all",{expectedInstance:randomUUID()});
      assert.equal(stale.status,409);
      assert.equal(stale.cookie,null);

      const organizerHeaders={
        "X-GroupRide-Protocol":"2","X-GroupRide-Session":session.instance,"X-GroupRide-Organizer":session.user.id,
      };
      const trip=await page.evaluate(async headers=>{
        const response=await fetch("/api/trips",{
          method:"POST",headers:{...headers,"Content-Type":"application/json","Idempotency-Key":crypto.randomUUID()},
          body:JSON.stringify({name:"Owned HTTP fixture",destinationLabel:"Union",departAt:"2028-01-01T12:00:00Z"}),
        });
        return {status:response.status,body:await response.json()};
      },organizerHeaders);
      assert.equal(trip.status,201);
      const tripPath="/api/trips/"+trip.body.id;
      const checks=await page.evaluate(async ({headers,tripPath})=>{
        const stale=await fetch(tripPath);
        const legacy=await fetch(tripPath,{headers:{"X-GroupRide-Protocol":"2","X-GroupRide-Scope":"legacy"}});
        const owner=await fetch(tripPath,{headers});
        const list=await fetch("/api/trips",{headers});
        return {stale:stale.status,legacy:legacy.status,owner:owner.status,list:await list.json()};
      },{headers:organizerHeaders,tripPath});
      assert.deepEqual([checks.stale,checks.legacy,checks.owner],[426,401,200]);
      assert.deepEqual(checks.list.trips.map((row:{id:string})=>row.id),[trip.body.id]);

      const client = await playwrightRequest.newContext({baseURL:origin,extraHTTPHeaders:{Origin:origin}});
      try {
        const email="other-http-check@example.test";
        const issue = await client.post("/api/auth/email/request",{data:{email,expectedInstance:null}});
        assert.equal(issue.status(),202);
        const challenge=await issue.json();
        const mail=JSON.parse(await readFile(path.join(localDir,"test-auth-mail",challenge.label+".json"),"utf8"));
        const verify=await client.post("/api/auth/email/verify",{data:{
          email,challengeId:challenge.challengeId,expectedInstance:null,code:mail.code,attemptId:randomUUID(),
        }});
        assert.equal(verify.status(),200);
        const other=await verify.json();
        const ownerCookie=(await context.cookies(origin)).find(item=>item.httpOnly);
        const otherCookie=(await client.storageState()).cookies.find(item=>item.httpOnly);
        assert.ok(ownerCookie && otherCookie);
        const snapshot=await context.request.get(origin+tripPath,{headers:organizerHeaders});
        assert.equal(snapshot.status(),200);
        await checkTripAuthorization(trip.body.id,(await snapshot.json()).inviteId,
          {...organizerHeaders,Cookie:`${ownerCookie.name}=${ownerCookie.value}`},
          {"X-GroupRide-Protocol":"2","X-GroupRide-Session":other.instance,"X-GroupRide-Organizer":other.user.id,
            Cookie:`${otherCookie.name}=${otherCookie.value}`});
      } finally { await client.dispose(); }

      // Close the browser process and reopen the same persistent profile.
      await context.close();
      context=await chromium.launchPersistentContext(profile,{headless:true});
      page=await context.newPage();
      await page.goto(origin);
      const still=await request("session",undefined,{"X-GroupRide-Session":session.instance});
      assert.equal(still.status,200);
      assert.equal(still.body.instance,session.instance);
      assert.equal(still.body.user.id,session.user.id);
      assert.equal(still.cookie,null);
      const renewal=await request("activity",{expectedInstance:session.instance});
      assert.equal(renewal.status,200);
      assert.equal(renewal.cookie,null);
      const logout=await request("sign-out",{expectedInstance:session.instance});
      assert.equal(logout.status,204);
      assert.match(logout.cookie??"",/Max-Age=0/);
      const absent=await request("session");
      assert.deepEqual(absent.body,{user:null});
      console.log("Production auth probe: browser fetch, inter-tab Web Locks, persistent profile login, cookie writers, synthetic origin rejection, activity and revocation passed.");
      await checkOrganizerBrowser(context, page, localDir, setupUrl, legacyTrip);
      const organizer = await page.evaluate(() => JSON.parse(localStorage.getItem("groupride.organizer")!).instance as string);
      const who = await page.request.get(origin + "/api/auth/session", {headers:{"X-GroupRide-Session":organizer}});
      assert.equal(who.status(), 200);
      const {user} = await who.json();
      const identity = {
        Origin:origin, "X-GroupRide-Protocol":"2", "X-GroupRide-Session":organizer, "X-GroupRide-Organizer":user.id,
      };
      const search = await page.request.post(origin + "/api/locations/search", {
        headers:identity,data:{query:"Event Hall",purpose:"venue"},
      });
      assert.equal(search.status(),200);
      const venue = (await search.json()).suggestions.find((item:{selectable:boolean})=>item.selectable).token;
      const addressBody = {name:"Earlier address creation",departAt:"2099-01-01T12:00:00Z",locationMode:"address",venueSelectionToken:venue};
      const addressKey = randomUUID();
      const create = (key:string) => page.request.post(origin + "/api/trips", {
        headers:{...identity,"Idempotency-Key":key},data:addressBody,
      });
      const createdAddress = await create(addressKey);
      assert.equal(createdAddress.status(),201);
      const addressId = (await createdAddress.json()).id;
      await context.close();
      await stop(server);
      server = launch("off");
      await ready(server);
      context=await chromium.launchPersistentContext(profile,{headless:true,viewport:{width:390,height:840}});
      page=await context.newPage();
      await page.goto(origin + "/my-trips");
      await page.getByRole("link", { name: "Manage Browser-owned trip" }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
      const replay = await create(addressKey);
      assert.equal(replay.status(),201);
      assert.equal(replay.headers()["idempotency-replayed"],"true");
      assert.equal((await replay.json()).id,addressId);
      const slot = "groupride.pending.v1";
      const staleKey = randomUUID();
      const disabledCreation = await create(staleKey);
      assert.equal(disabledCreation.status(),422);
      const rejection = await disabledCreation.json();
      assert.equal(rejection.error.code,"ADDRESS_CREATION_DISABLED");
      assert.deepEqual(rejection.operation,{key:staleKey,outcome:"not_applied"});
      await page.evaluate(({slot,key,body,organizerId}) => sessionStorage.setItem(slot,JSON.stringify({
        version:2,scope:"organizer",organizerId,
        operation:{key,method:"POST",canonicalRoute:"/api/trips",tripId:null,normalizedBody:body},
      })), {slot,key:staleKey,body:addressBody,organizerId:user.id});
      const dialog = page.getByRole("dialog", {name:"Create a trip"});
      await page.reload();
      await page.getByRole("button", {name:"Resume creation"}).click();
      assert.equal(await dialog.getByLabel("Trip type").count(),0);
      const retry = page.waitForResponse(r=>r.url()===origin+"/api/trips" && r.status()===422);
      await dialog.getByRole("button", {name:"Retry creation"}).click();
      const addressRetry = await retry;
      assert.equal(addressRetry.headers()["idempotency-replayed"],"true");
      assert.deepEqual(await addressRetry.json(),rejection);
      await dialog.getByText("Address trip creation is disabled. Choose Zones to create a new trip.").waitFor();
      assert.equal(await page.evaluate(key=>sessionStorage.getItem(key),slot),null);
      await dialog.getByLabel("Trip name").fill("Zones after address rejection");
      await dialog.getByLabel("Destination").fill("Union");
      await fillDeparture(page,"2099-01-02","12:00");
      await dialog.getByRole("button", {name:"Create trip",exact:true}).click();
      await page.getByRole("heading", {name:"Zones after address rejection"}).waitFor();
      await page.goto(origin + "/create");
      await dialog.getByLabel("Destination").waitFor();
      assert.equal(await dialog.getByLabel("Trip type").count(),0);
      console.log("Zones-only launch replayed earlier address creation and cleared a stale address request with a durable rejection before Zones creation.");
      await page.goto(origin + "/sign-in");
      await page.waitForURL(origin + "/my-trips");
      await page.getByRole("link", { name: "Manage Browser-owned trip" }).waitFor();
      await page.getByRole("link", { name: "Manage Browser-owned trip" }).click();
      await page.getByRole("button", { name: "Organizer account" }).click();
      await page.getByRole("button", { name: "View profile" }).click();
      await page.waitForURL(origin + "/sign-in?view=profile");
      await page.getByRole("button", { name: "Sign out all browsers" }).waitFor();
      const backToTrips = page.getByRole("button", { name: "Back", exact: true, includeHidden: true });
      await backToTrips.waitFor();
      async function checkSignedOutPage() {
        await page.waitForURL(origin + "/sign-in");
        await page.getByRole("heading", { name: "Organizer sign-in" }).waitFor();
        assert.equal(await backToTrips.count(), 0, "Signed-out sign-in must omit the back arrow.");
      }
      page.once("dialog", dialog => void dialog.accept());
      const cleared = page.waitForResponse(r=>r.url().endsWith("/api/auth/sign-out-all") && r.status()===204);
      const signedOut = page.waitForEvent("framenavigated", frame => frame === page.mainFrame());
      await page.getByRole("button", { name: "Sign out all browsers" }).click();
      await cleared;
      await signedOut;
      await page.getByRole("button", { name: "Email a code" }).waitFor();
      await checkSignedOutPage();
      assert.equal(await page.evaluate(() => sessionStorage.getItem("groupride.organizer.return")), null);
      await page.waitForFunction(()=> { const m=JSON.parse(localStorage.getItem("groupride.organizer")??"null"); return m?.instance===null && !m.pending; });
      await page.goBack();
      await checkSignedOutPage();
      await page.goto(origin + "/my-trips");
      await page.getByRole("button", { name: "Sign in to see your trips" }).waitFor();
      console.log("My Trips reopened after app and persistent Chromium profile restart at phone width; explicit all-browser logout cleared the view.");
      await checkLateCookie(context, page, localDir);
      await checkVerifyReadback(page, localDir);
      console.log("A lost verify response required a fresh code without a cookie and recovered the intended account when the cookie arrived.");
      await page.goto(origin + "/");
      await page.getByText("You have no active trips.").waitFor();
      await page.goto(origin + "/my-trips");
      await page.getByText("You have no active trips.").waitFor();
      await page.getByRole("button", { name: "Organizer account" }).click();
      const browserLogout = page.waitForResponse(r => r.url().endsWith("/api/auth/sign-out") && r.status() === 204);
      await page.getByRole("button", { name: "Sign out", exact: true }).click();
      await browserLogout;
      await checkSignedOutPage();
      for (const step of ["back", "back", "forward"]) {
        if (step === "back") await page.goBack();
        else await page.goForward();
        await checkSignedOutPage();
      }
      await page.goto(origin + "/my-trips");
      await page.getByRole("button", { name: "Sign in to see your trips" }).waitFor();
      console.log("Profile dropdown signed out the current browser. Back and Forward returned to sign-in.");
      await page.goto(origin + "/sign-in");
      await codeFromForm(page, localDir, "before-late-logout@example.test");
      await verifyFromForm(page, "/my-trips");
      await page.getByText("You have no active trips.").waitFor();
      await checkLateLogout(context, page, localDir);
      // A rejected code from this tab's own verification keeps its challenge
      // usable, with a cleared code input, while external transitions erase it.
      await page.goto(origin + "/sign-in");
      await codeFromForm(page, localDir, "wrong-code-retry@example.test");
      const correct = await page.getByLabel("Verification code").inputValue();
      await page.getByLabel("Verification code").fill(correct === "000000" ? "111111" : "000000");
      const wrong = page.waitForResponse(r => r.url().endsWith("/api/auth/email/verify") && r.status() === 401);
      await page.getByRole("button",{name:"Verify code"}).click();
      await wrong;
      await page.getByRole("alert").filter({hasText:"The code is invalid or expired."}).waitFor();
      assert.equal(await page.getByLabel("Verification code").inputValue(),"");
      await page.getByLabel("Verification code").fill(correct);
      await verifyFromForm(page,"/my-trips");
      await page.getByText("You have no active trips.").waitFor();
      console.log("A local wrong-code response preserved the challenge for a corrected code.");
      await checkAdmissionAndExpiry(page,setupUrl,localDir);
    } finally { await context.close(); }
  } finally {
    try { await stop(server); }
    finally {
      await runSetup(setupUrl,testDatabase,"reset");
      await rm(localDir,{recursive:true,force:true});
    }
  }
  assert.deepEqual([...audited].sort(),["authorization","claim","delivery","email/request","email/verify","sign-out","sign-out-all"]);
  console.log("Sanitized audit output verified across both server launches.");
}
main().catch(error=>{console.error(error instanceof Error ? error.message : "Authentication HTTP check failed.");process.exitCode=1;});
