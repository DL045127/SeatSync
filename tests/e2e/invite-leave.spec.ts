import { expect, type Page } from "@playwright/test";
import { test, organizerHeaders } from "./organizer.ts";

async function join(page: Page, invite: URL, name: string, role: "driver" | "passenger") {
  await page.goto(invite.href);
  await page.getByRole("combobox", { name: "Join as" }).selectOption(role === "driver" ? "drivers" : "requests");
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByRole("combobox", { name: "Pickup zone" }).selectOption("north");
  await page.getByRole("button", { name: `Join as ${role}` }).click();
  await expect(page.getByRole("heading", { name: "You’re registered" })).toBeVisible();
  return new URL(await page.getByLabel("Private registration link").inputValue());
}

test("a late registration reply remains recoverable from the shared invite", async ({ page }) => {
  await page.goto("/create");
  const created = await page.request.post("/api/trips", {
    headers: { ...await organizerHeaders(page), "idempotency-key": crypto.randomUUID() },
    data: { name: "Recover a private link", destinationLabel: "Union", departAt: "2027-04-10T09:30Z" },
  });
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  const trip = "/api/trips/" + id;
  await page.goto("/trips/" + id);
  const invite = new URL((await page.getByRole("link", { name: "Open invite" }).getAttribute("href"))!, page.url());
  const driverLink = await join(page, invite, "Dana", "driver");
  await page.goto(invite.href);

  const register = "/api/guest/requests";
  let reportCommit!: (receipt: { key: string; token: string }) => void;
  const committed = new Promise<{ key: string; token: string }>(resolve => { reportCommit = resolve; });
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route("**" + register, async route => {
    const response = await route.fetch();
    const body = await response.json();
    reportCommit({ key: route.request().headers()["idempotency-key"], token: body.leaveToken });
    await held;
    await route.fulfill({ response });
  }, { times: 1 });

  await page.getByLabel("Name", { exact: true }).fill("Alex");
  await page.getByRole("combobox", { name: "Pickup zone" }).selectOption("north");
  await page.getByRole("button", { name: "Join as passenger" }).click();
  const { key, token } = await committed;
  try {
    expect(token).toEqual(expect.any(String));
    const roster = await (await page.request.get(trip, { headers: await organizerHeaders(page) })).json();
    expect(roster.requests).toMatchObject([{ name: "Alex", active: true }]);

    await page.goto(driverLink.href);
    await expect(page.getByText("Awaiting a saved plan from the organizer.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Leave trip" })).toBeDisabled();
  } finally {
    release();
  }

  // The enabled action proves the original request has finished on the private page.
  await expect(page.getByRole("button", { name: "Leave trip" })).toBeEnabled();
  await expect(page.getByLabel("Private registration link")).toHaveValue(driverLink.href);
  await expect(page.getByRole("button", { name: "Retry registration" })).toHaveCount(0);

  await page.goto(invite.href);
  await page.reload();
  const retry = page.getByRole("button", { name: "Retry registration" });
  await expect(retry).toBeEnabled();
  const replay = page.waitForResponse(response => response.url().endsWith(register));
  await retry.click();
  const response = await replay;
  expect(response.request().headers()["idempotency-key"]).toBe(key);
  expect(response.status()).toBe(201);
  const passengerLink = new URL(invite);
  const privateFragment = new URLSearchParams(passengerLink.hash.slice(1));
  privateFragment.set("leave", "passenger." + token);
  passengerLink.hash = privateFragment.toString();
  await expect(page.getByLabel("Private registration link")).toHaveValue(passengerLink.href);
  await expect(page.getByText("Awaiting a saved plan from the organizer.")).toBeVisible();
  const roster = await (await page.request.get(trip, { headers: await organizerHeaders(page) })).json();
  expect(roster.requests).toMatchObject([{ name: "Alex", active: true }]);
});

test("ISSUE-210: open guest links refresh on return and while visible without a reload", async ({ page, browser }) => {
  await page.goto("/create");
  const created = await page.request.post("/api/trips", {
    headers: { ...await organizerHeaders(page), "idempotency-key": crypto.randomUUID() },
    data: { name: "Live guest status", destinationLabel: "Union", departAt: "2028-04-10T09:30Z" },
  });
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  await page.goto("/trips/" + id);
  const invite = new URL((await page.getByRole("link", { name: "Open invite" }).getAttribute("href"))!, page.url());
  const guest = await browser.newPage({ storageState: { cookies: [], origins: [] } });
  try {
    await guest.clock.install();
    const driverLink = await join(guest, invite, "Dana", "driver");
    const passengerLink = await join(guest, invite, "Alex", "passenger");
    const waiting = guest.getByText("Awaiting a saved plan from the organizer.");
    await expect(waiting).toBeVisible();
    const loaded = await guest.evaluate(() => performance.timeOrigin);
    await page.bringToFront();
    await expect(page.getByText(/Dana \(north\)/)).toBeVisible();
    await expect(page.getByText(/Alex \(north\)/)).toBeVisible();
    await page.getByRole("button", { name: "Preview", exact: true }).click();
    await page.getByRole("button", { name: "Save plan" }).click();
    await expect(page.getByTestId("trip-status")).toContainText("Plan saved");
    await guest.bringToFront();
    await expect(guest.getByText("You have a saved ride assignment.")).toBeVisible();
    expect(await guest.evaluate(() => performance.timeOrigin)).toBe(loaded);

    // Switch the fragment in place. Only the new registration may receive updates.
    await guest.evaluate(hash => { location.hash = hash; }, driverLink.hash);
    await expect(guest.getByText("The saved plan assigns you 1 passenger.")).toBeVisible();
    const [role, token] = new URLSearchParams(passengerLink.hash.slice(1)).get("leave")!.split(".");
    const left = await guest.request.post(new URL("/api/guest/leave", invite).href, {
      headers: { "idempotency-key": crypto.randomUUID() }, data: { inviteId: new URLSearchParams(invite.hash.slice(1)).get("invite"), payload: { role, token } },
    });
    expect(left.status()).toBe(200);
    await guest.clock.fastForward(5_000);
    await expect(waiting).toBeVisible();
    expect(await guest.evaluate(() => performance.timeOrigin)).toBe(loaded);
    await guest.evaluate(hash => { location.hash = hash; }, passengerLink.hash);
    await expect(guest.getByRole("heading", { name: "You left the trip" })).toBeVisible();
  } finally {
    await guest.close();
  }
});

test("private registration status and leave recovery stay scoped while the organizer updates", async ({ page, browser }) => {
  await page.goto("/create");
  const created = await page.request.post("/api/trips", {
    headers: { ...await organizerHeaders(page), "idempotency-key": crypto.randomUUID() },
    data: { name: "Guest leave", destinationLabel: "Union", departAt: "2027-04-10T09:30Z" },
  });
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  await page.goto("/trips/" + id);
  const invite = new URL((await page.getByRole("link", { name: "Open invite" }).getAttribute("href"))!, page.url());
  const leave = "/api/guest/leave";
  const guest = await browser.newPage({ storageState: { cookies: [], origins: [] } });
  const returning = await browser.newPage({ storageState: { cookies: [], origins: [] } });
  try {
    const driverLink = await join(guest, invite, "Dana", "driver");
    const riderLink = await join(guest, invite, "Alex", "passenger");
    expect(new URLSearchParams(driverLink.hash.slice(1)).get("leave")).toMatch(/^driver\./);
    expect(new URLSearchParams(riderLink.hash.slice(1)).get("leave")).toMatch(/^passenger\./);

    await returning.goto(invite.href);
    await expect(returning.getByRole("heading", { name: "Join this trip" })).toBeVisible();
    await expect(returning.getByRole("button", { name: "Leave trip" })).toHaveCount(0);
    const [role, token] = new URLSearchParams(riderLink.hash.slice(1)).get("leave")!.split(".");
    const send = (data: unknown) => returning.request.post(new URL(leave, invite).href, {
      headers: { "idempotency-key": crypto.randomUUID() }, data: { inviteId: new URLSearchParams(invite.hash.slice(1)).get("invite"), payload: data },
    });
    expect((await send({ role })).status()).toBe(400);
    expect((await send({ role: "driver", token })).status()).toBe(404);

    await returning.goto(driverLink.href);
    await expect(returning.getByText("Awaiting a saved plan from the organizer.")).toBeVisible();
    await returning.goto(riderLink.href);
    await expect(returning.getByText("Awaiting a saved plan from the organizer.")).toBeVisible();
    await page.reload();
    await page.getByRole("button", { name: "Preview", exact: true }).click();
    await page.getByRole("button", { name: "Save plan" }).click();
    await expect(page.getByTestId("trip-status")).toContainText("Plan saved");
    const organizerLoad = await page.evaluate(() => performance.timeOrigin);

    await returning.goto(driverLink.href);
    await expect(returning.getByText("The saved plan assigns you 1 passenger.")).toBeVisible();
    await returning.goto(riderLink.href);
    await expect(returning.getByText("You have a saved ride assignment.")).toBeVisible();
    const statusUrl = new URL(leave.replace(/\/leave$/, "/status"), invite).href;
    const inviteId = new URLSearchParams(invite.hash.slice(1)).get("invite");
    const scopedStatus = await returning.request.post(statusUrl, { data: { inviteId, payload: { role, token } } });
    expect(await scopedStatus.json()).toEqual({ state: "saved_plan", assignedCount: 1 });
    expect((await returning.request.post(statusUrl, { data: { inviteId, payload: { role: "driver", token } } })).status()).toBe(404);

    let firstKey: string | undefined;
    await returning.route("**" + leave, async route => {
      firstKey = route.request().headers()["idempotency-key"];
      await route.fulfill({ status: 503, json: { error: { code: "DATABASE_UNAVAILABLE" } } });
    }, { times: 1 });
    returning.once("dialog", dialog => void dialog.accept());
    await returning.getByRole("button", { name: "Leave trip" }).click();
    await expect(returning.getByText(/couldn’t confirm that you left/)).toBeVisible();

    await returning.goto(driverLink.href);
    await returning.reload();
    await expect(returning.getByText("The saved plan assigns you 1 passenger.")).toBeVisible();
    await expect(returning.getByRole("button", { name: "Retry leaving" })).toHaveCount(0);
    await expect(returning.getByRole("heading", { name: "You left the trip" })).toHaveCount(0);
    await expect(page.getByText(/Alex \(north\)/)).toBeVisible();

    await returning.goto(riderLink.href);
    await page.bringToFront();
    await returning.route("**" + leave, async route => {
      expect(route.request().headers()["idempotency-key"]).toBe(firstKey);
      expect((await route.fetch()).status()).toBe(200);
      await route.fulfill({ status: 503, json: { error: { code: "DATABASE_UNAVAILABLE" } } });
    }, { times: 1 });
    await returning.getByRole("button", { name: "Retry leaving" }).click();
    await expect(returning.getByText(/couldn’t confirm that you left/)).toBeVisible();
    expect(await page.evaluate(() => document.visibilityState)).toBe("visible");
    await expect(page.getByText("No active passengers.")).toBeVisible();
    await expect(page.getByTestId("trip-status")).toContainText("Needs a new plan");
    await expect(page.getByTestId("saved-assignments")).toHaveCount(0);
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(organizerLoad);

    await returning.reload();
    await expect(returning.getByText("This registration is already inactive.")).toBeVisible();
    const replay = returning.waitForResponse(response => response.url().endsWith(leave));
    await returning.getByRole("button", { name: "Retry leaving" }).click();
    expect((await replay).request().headers()["idempotency-key"]).toBe(firstKey);
    await expect(returning.getByRole("heading", { name: "You left the trip" })).toBeVisible();
    await returning.reload();
    await expect(returning.getByRole("heading", { name: "You left the trip" })).toBeVisible();
    await expect(returning.getByRole("button", { name: "Leave trip" })).toHaveCount(0);

    await expect(page.getByText(/Dana \(north\)/)).toBeVisible();
    await expect(page.getByTestId("trip-status")).toContainText("Needs a new plan");
    const version = await page.getByTestId("trip-status").getAttribute("data-version");
    expect((await send({ role, token })).status()).toBe(200);
    await page.reload();
    await expect(page.getByTestId("trip-status")).toHaveAttribute("data-version", version!);

    await returning.goto(driverLink.href);
    await expect(returning.getByText("Awaiting a saved plan from the organizer.")).toBeVisible();
    returning.once("dialog", dialog => void dialog.accept());
    await returning.getByRole("button", { name: "Leave trip" }).click();
    await expect(returning.getByRole("heading", { name: "You left the trip" })).toBeVisible();
    await page.bringToFront();
    await expect(page.getByText("No active drivers.")).toBeVisible();
  } finally {
    await Promise.all([guest.close(), returning.close()]);
  }
});

test("the organizer keeps an edit draft through guest departure and a stale save", async ({ page, browser }) => {
  await page.goto("/create");
  const created = await page.request.post("/api/trips", {
    headers: { ...await organizerHeaders(page), "idempotency-key": crypto.randomUUID() },
    data: { name: "Edit while guests leave", destinationLabel: "Union", departAt: "2027-04-10T09:30Z" },
  });
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  const trip = "/api/trips/" + id;
  await page.goto("/trips/" + id);
  const invite = new URL((await page.getByRole("link", { name: "Open invite" }).getAttribute("href"))!, page.url());

  const guest = await browser.newPage({ storageState: { cookies: [], origins: [] } });
  try {
    await join(guest, invite, "Dana", "driver");
    await join(guest, invite, "Alex", "passenger");
    await guest.getByText("Awaiting a saved plan from the organizer.").waitFor();
    await page.bringToFront();
    await expect(page.getByText(/Alex \(north\)/)).toBeVisible();
    await page.getByRole("button", { name: "Edit driver Dana" }).click();
    const editor = page.getByRole("form", { name: "Edit driver details" });
    const name = editor.getByLabel("Name");
    const seats = editor.getByLabel("Seats available");
    const save = editor.getByRole("button", { name: "Save changes" });
    const conflict = editor.getByText(/The trip changed while you were editing/);
    await name.fill("Dani");
    await seats.fill("4");

    guest.once("dialog", dialog => void dialog.accept());
    await guest.getByRole("button", { name: "Leave trip" }).click();
    await expect(guest.getByRole("heading", { name: "You left the trip" })).toBeVisible();
    expect(await page.evaluate(() => document.visibilityState)).toBe("visible");
    await expect(page.getByText("No active passengers.")).toBeVisible();
    await expect(conflict).toBeVisible();
    await expect(name).toHaveValue("Dani");
    await expect(seats).toHaveValue("4");
    await expect(save).toBeDisabled();

    const current = await (await page.request.get(trip, { headers: await organizerHeaders(page) })).json();
    const driverRoute = trip + "/drivers/" + current.drivers[0].id;
    await page.route("**" + driverRoute, async route => {
      expect(route.request().postDataJSON().baseVersion).toBe(current.version);
      const other = await page.request.patch(driverRoute, {
        headers: { ...await organizerHeaders(page), "idempotency-key": crypto.randomUUID() },
        data: { baseVersion: current.version, details: { name: "Dana Lee", zoneId: "north", seatCapacity: 2 } },
      });
      expect(other.status()).toBe(200);
      await route.continue();
    }, { times: 1 });
    await editor.getByRole("button", { name: "Keep draft" }).click();
    const stale = page.waitForResponse(response =>
      response.request().method() === "PATCH" && response.url().endsWith(driverRoute));
    await save.click();
    expect((await stale).status()).toBe(409);
    await expect(editor.getByText(/Current registration for Dana Lee at north · 2 seats/)).toBeVisible();
    await expect(conflict).toBeVisible();
    await expect(name).toHaveValue("Dani");
    await expect(seats).toHaveValue("4");
    await expect(save).toBeDisabled();

    await editor.getByRole("button", { name: "Keep draft" }).click();
    await save.click();
    await expect(editor).toHaveCount(0);
    await expect(page.getByText(/Dani \(north\) seats 4/)).toBeVisible();
    const saved = await (await page.request.get(trip, { headers: await organizerHeaders(page) })).json();
    expect(saved.drivers).toMatchObject([{ name: "Dani", seatCapacity: 4 }]);
  } finally {
    await guest.close();
  }
});

test("an older successful registration replay shows completion without a private link", async ({ page }) => {
  await page.goto("/create");
  const created = await page.request.post("/api/trips", {
    headers: { ...await organizerHeaders(page), "idempotency-key": crypto.randomUUID() },
    data: { name: "Older guest receipt", destinationLabel: "Union", departAt: "2027-04-10T09:30Z" },
  });
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  await page.goto("/trips/" + id);
  const invite = new URL((await page.getByRole("link", { name: "Open invite" }).getAttribute("href"))!, page.url());
  const register = "/api/guest/requests";

  let key: string | undefined;
  await page.route("**" + register, async route => {
    key = route.request().headers()["idempotency-key"];
    expect((await route.fetch()).status()).toBe(201);
    await route.fulfill({ status: 503, json: { error: { code: "DATABASE_UNAVAILABLE" } } });
  }, { times: 1 });
  await page.goto(invite.href);
  await page.getByLabel("Name", { exact: true }).fill("Alex");
  await page.getByRole("combobox", { name: "Pickup zone" }).selectOption("north");
  await page.getByRole("button", { name: "Join as passenger" }).click();
  await expect(page.getByText(/couldn’t confirm your registration/)).toBeVisible();

  await page.reload();
  await page.route("**" + register, async route => {
    expect(route.request().headers()["idempotency-key"]).toBe(key);
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    const body = await response.json();
    expect(body.operation).toMatchObject({ key, outcome: "applied" });
    expect(body.leaveToken).toEqual(expect.any(String));
    delete body.leaveToken;
    await route.fulfill({ status: 201, json: body });
  }, { times: 1 });
  await page.getByRole("button", { name: "Retry registration" }).click();
  await expect(page.getByRole("heading", { name: "You’re registered" })).toBeVisible();
  await expect(page.getByText(/Ask the organizer if you need to leave the trip/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Join as passenger" })).toHaveCount(0);
  await expect(page.getByLabel("Private registration link")).toHaveCount(0);
  const roster = await (await page.request.get("/api/trips/" + id, { headers: await organizerHeaders(page) })).json();
  expect(roster.requests).toMatchObject([{ name: "Alex", active: true }]);
});

test("ISSUE-203: guest registration and leave retry require the unchanged stored request", async ({ page, browser }) => {
  await page.goto("/create");
  const created = await page.request.post("/api/trips", {
    headers: {...await organizerHeaders(page),"idempotency-key":crypto.randomUUID()},
    data:{name:"Guest storage guard",destinationLabel:"Union",departAt:"2099-01-01T12:00Z"},
  });
  expect(created.status()).toBe(201);
  const {id} = await created.json();
  await page.goto("/trips/" + id);
  const invite = new URL((await page.getByRole("link",{name:"Open invite"}).getAttribute("href"))!,page.url());
  const guest = await browser.newPage({storageState:{cookies:[],origins:[]}});
  const slot = "groupride.pending.v1";
  async function blockTamperedRetry(button: string, endpoint: string) {
    const raw = (await guest.evaluate(key=>sessionStorage.getItem(key),slot))!;
    const changed = JSON.parse(raw);
    changed.operation.normalizedBody = endpoint.endsWith("/leave")
      ? {...changed.operation.normalizedBody,token:crypto.randomUUID()}
      : {...changed.operation.normalizedBody,name:"Different guest"};
    const changedKey = {...changed,operation:{...JSON.parse(raw).operation,key:crypto.randomUUID()}};
    const changedRoute = {...changed,operation:{...JSON.parse(raw).operation,canonicalRoute:`/api/invites/${crypto.randomUUID()}/${endpoint.split("/").pop()}`}};
    const changedScope = {...JSON.parse(raw),scope:"legacy"};
    let sent = 0;
    const count = (request: import("@playwright/test").Request) => {if(request.url().endsWith(endpoint)) sent++;};
    guest.on("request",count);
    for (const replacement of [null,"{broken",JSON.stringify(changed),JSON.stringify(changedKey),JSON.stringify(changedRoute),JSON.stringify(changedScope),JSON.stringify(changed.operation)]) {
      await guest.evaluate(({slot,replacement})=>replacement===null?sessionStorage.removeItem(slot):sessionStorage.setItem(slot,replacement),{slot,replacement});
      await guest.getByRole("button",{name:button}).click();
      await expect(guest.getByRole("alert").filter({hasText:"Retry is blocked."})).toBeVisible();
      expect(await guest.evaluate(key=>sessionStorage.getItem(key),slot)).toBe(replacement);
    }
    expect(sent).toBe(0);
    guest.off("request",count);
    await guest.evaluate(({slot,raw})=>sessionStorage.setItem(slot,raw),{slot,raw});
  }
  try {
    await guest.goto(invite.href);
    const route = "/api/guest";
    await guest.route("**"+route+"/drivers",r=>r.fulfill({status:503,json:{error:{code:"DATABASE_UNAVAILABLE"}}}),{times:1});
    await guest.getByLabel("Join as").selectOption("drivers");
    await guest.getByLabel("Name",{exact:true}).fill("Dana");
    await guest.getByLabel("Pickup zone").selectOption("north");
    await guest.getByRole("button",{name:"Join as driver"}).click();
    await expect(guest.getByText(/couldn’t confirm your registration/)).toBeVisible();
    await blockTamperedRetry("Retry registration",route+"/drivers");
    const before = await (await page.request.get("/api/trips/"+id,{headers:await organizerHeaders(page)})).json();
    expect(before.drivers).toHaveLength(0);
    await guest.getByRole("button",{name:"Retry registration"}).click();
    await expect(guest.getByText("You joined as a driver")).toBeVisible();
    await guest.route("**"+route+"/leave",r=>r.fulfill({status:503,json:{error:{code:"DATABASE_UNAVAILABLE"}}}),{times:1});
    guest.once("dialog",dialog=>void dialog.accept());
    await guest.getByRole("button",{name:"Leave trip"}).click();
    await expect(guest.getByText(/couldn’t confirm that you left/)).toBeVisible();
    await blockTamperedRetry("Retry leaving",route+"/leave");
    const active = await (await page.request.get("/api/trips/"+id,{headers:await organizerHeaders(page)})).json();
    expect(active.drivers).toMatchObject([{name:"Dana",active:true}]);
    await guest.getByRole("button",{name:"Retry leaving"}).click();
    await expect(guest.getByRole("heading",{name:"You left the trip"})).toBeVisible();
    expect(await guest.evaluate(key=>sessionStorage.getItem(key),slot)).toBeNull();
  } finally {await guest.close();}
});

test("ISSUE-218: saved links are opt-in, scoped and never used automatically for a damaged link", async ({ page, browser }) => {
  await page.goto("/my-trips");
  const headers = await organizerHeaders(page);
  async function createInvite(name: string) {
    const response = await page.request.post("/api/trips", {
      headers: { ...headers, "idempotency-key": crypto.randomUUID() },
      data: { name, destinationLabel: "Union", departAt: "2030-04-10T09:30Z" },
    });
    expect(response.status()).toBe(201);
    await page.goto("/trips/" + (await response.json()).id);
    return new URL((await page.getByRole("link", { name: "Open invite" }).getAttribute("href"))!, page.url());
  }
  const invite = await createInvite("Saved registration");
  const other = await createInvite("Separate registration");
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  try {
    const guest = await context.newPage();
    const privateLink = await join(guest, invite, "Sam", "passenger");
    const remember = guest.getByRole("button", { name: "Remember registration on this browser" });
    await expect(remember).toBeVisible();
    const returning = await context.newPage();
    const form = returning.getByRole("heading", { name: "Join this trip" });
    const view = returning.getByRole("button", { name: "View saved registration" });
    await returning.goto(invite.href);
    await expect(form).toBeVisible();
    await guest.evaluate(() => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (this === localStorage) {
          Storage.prototype.setItem = write;
          throw new DOMException("Storage disabled", "SecurityError");
        }
        write.call(this, key, value);
      };
    });
    await remember.click();
    await expect(guest.getByText(/Couldn’t update the saved registration/)).toBeVisible();
    await expect(form).toBeVisible();
    await remember.click();
    await expect(view).toBeVisible();
    await returning.goto(other.href);
    await expect(form).toBeVisible();
    let requests = 0;
    returning.on("request", request => {
      if (/\/api\/guest\/(status|requests|drivers|leave)$/.test(request.url())) requests++;
    });
    for (const broken of [privateLink.href.slice(0, -5), privateLink.href + "&leave=bad", invite.href + "&lea"]) {
      await returning.goto(broken);
      await expect(returning.getByRole("heading", { name: /incomplete or invalid/ })).toBeVisible();
      await expect(form).toHaveCount(0);
      await expect(view).toBeVisible();
    }
    await returning.goto(invite.href);
    await expect(returning.getByRole("button", { name: "Register someone else" })).toBeVisible();
    await expect(form).toHaveCount(0);
    expect(requests).toBe(0);
    await view.click();
    await expect(returning.getByText("Awaiting a saved plan from the organizer.")).toBeVisible();
    expect(returning.url() === privateLink.href).toBe(true);

    await returning.goto(invite.href);
    await returning.getByRole("button", { name: "Register someone else" }).click();
    await returning.getByLabel("Name", { exact: true }).fill("Pat");
    await returning.getByRole("combobox", { name: "Pickup zone" }).selectOption("east");
    await returning.getByRole("button", { name: "Join as passenger" }).click();
    await expect(returning.getByRole("button", { name: /Replace saved registration/ })).toBeVisible();
    await returning.goto(invite.href);
    await view.click();
    await expect(returning.getByRole("button", { name: "Forget saved registration" })).toBeVisible();
    expect(returning.url() === privateLink.href).toBe(true);
    await returning.getByRole("button", { name: "Forget saved registration" }).click();
    await expect(remember).toBeVisible();
    await returning.goto(invite.href);
    await expect(form).toBeVisible();
    await remember.click();
    await expect(view).toBeVisible();
    guest.once("dialog", dialog => void dialog.accept());
    await guest.getByRole("button", { name: "Leave trip" }).click();
    await expect(guest.getByRole("heading", { name: "You left the trip" })).toBeVisible();
    await expect(form).toBeVisible();
    await returning.goto(privateLink.href.slice(0, -4));
    await expect(returning.getByRole("heading", { name: /incomplete or invalid/ })).toBeVisible();
    await expect(view).toHaveCount(0);
    await expect(form).toHaveCount(0);
  } finally { await context.close(); }
});
