import { expect } from "@playwright/test";
import { test, organizerHeaders } from "./organizer.ts";
import { fillDeparture } from "./departure.ts";

test("an invite lets guests join both roles and recovers a lost registration reply", async ({ page, browser }) => {
  await page.goto("/create");
  await page.getByLabel("Trip name").fill("Volunteer day");
  await page.getByLabel("Destination").fill("Riverside Park");
  await fillDeparture(page, "2027-04-10", "09:30", "America/Chicago");
  await page.getByRole("button", { name: "Create trip" }).click();
  await expect(page.getByRole("heading", { name: "Volunteer day" })).toBeVisible();
  const organizer = new URL(page.url());
  const invite = new URL((await page.getByRole("link", { name: "Open invite" }).getAttribute("href"))!, organizer);
  expect(invite.pathname).toBe("/join");
  expect(invite.search).toBe("");
  const inviteId = new URLSearchParams(invite.hash.slice(1)).get("invite")!;
  expect(inviteId).not.toBe(organizer.pathname.split("/").pop());

  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  try {
    const guest = await context.newPage();
    const requestTargets: string[] = [];
    guest.on("request", request => {
      const url = new URL(request.url());
      requestTargets.push(url.pathname + url.search);
    });
    await guest.goto(invite.href);
    await expect(guest.getByRole("heading", { name: "Volunteer day" })).toBeVisible();
    const skip = guest.getByRole("button", { name: "Skip to main content" });
    await skip.focus();
    await skip.press("Enter");
    await expect(guest.locator("#main-content")).toBeFocused();
    expect(new URL(guest.url()).hash === invite.hash).toBe(true);
    await expect(guest.getByText(/Riverside Park/)).toBeVisible();
    await expect(guest.getByRole("heading", { name: "Register participants" })).toHaveCount(0);
    expect(await guest.locator("body").innerHTML()).not.toContain(organizer.pathname.split("/").pop());
    expect((await guest.request.get(new URL("/api/trips/" + inviteId, invite).href, {
      headers: { "X-GroupRide-Protocol": "2", "X-GroupRide-Scope": "legacy" },
    })).status()).toBe(404);
    await guest.getByLabel("Name", { exact: true }).fill("Lee");
    await guest.getByRole("combobox", { name: "Pickup zone" }).selectOption("east");

    const registration = "/api/guest/requests";
    let originalKey = "";
    await guest.route("**" + registration, async route => {
      originalKey = route.request().headers()["idempotency-key"];
      const request = route.request().postDataJSON();
      expect(request.inviteId).toBe(inviteId);
      // Simulate a receipt committed using the former transport before the browser upgraded.
      const committed = await guest.request.post(new URL(`/api/invites/${inviteId}/requests`, invite).href, {
        headers: { "idempotency-key": originalKey }, data: request.payload,
      });
      expect(committed.status()).toBe(201);
      await route.fulfill({ status: 503, json: { error: { code: "DATABASE_UNAVAILABLE" } } });
    }, { times: 1 });
    await guest.getByRole("button", { name: "Join as passenger" }).click();
    await expect(guest.getByText(/couldn’t confirm your registration/)).toBeVisible();
    await guest.reload();
    const replay = guest.waitForResponse(r => r.url().endsWith(registration));
    await guest.getByRole("button", { name: "Retry registration" }).click();
    const replayed = await replay;
    expect(replayed.request().headers()["idempotency-key"]).toBe(originalKey);
    expect(replayed.headers()["idempotency-replayed"]).toBe("true");
    await expect(guest.getByText(/You joined as a passenger/)).toBeVisible();
    const privateLink = new URL(await guest.getByLabel("Private registration link").inputValue());
    expect(privateLink.pathname).toBe("/join");
    const credentials = new URLSearchParams(privateLink.hash.slice(1));
    expect(credentials.get("invite")).toBe(inviteId);
    const registrationToken = credentials.get("leave")!.split(".")[1];
    await expect(guest.getByText("Awaiting a saved plan from the organizer.")).toBeVisible();
    expect(requestTargets).toContain("/api/guest/invitation");
    expect(requestTargets).toContain("/api/guest/requests");
    expect(requestTargets).toContain("/api/guest/status");
    for (const target of requestTargets) {
      expect(target.includes(inviteId) || target.includes(registrationToken)).toBe(false);
    }

    const otherGuest = await context.newPage();
    await otherGuest.goto(invite.href);
    await expect(otherGuest.getByText("Lee", { exact: true })).toHaveCount(0);
    await otherGuest.getByRole("combobox", { name: "Join as" }).selectOption("drivers");
    await otherGuest.getByLabel("Name", { exact: true }).fill("Dana");
    await otherGuest.getByRole("combobox", { name: "Pickup zone" }).selectOption("north");
    await otherGuest.getByLabel("Seats available").fill("2");
    await otherGuest.getByRole("button", { name: "Join as driver" }).click();
    await expect(otherGuest.getByText(/You joined as a driver/)).toBeVisible();

    await page.reload();
    await expect(page.getByText(/Dana \(north\) seats 2/)).toBeVisible();
    await expect(page.getByText(/Lee \(east\)/)).toHaveCount(1);
    await page.getByRole("button", { name: "Preview", exact: true }).click();
    await expect(page.getByTestId("preview-assignments").getByRole("article", { name: "Dana" })).toContainText("Lee");
  } finally {
    await context.close();
  }
});

test("address invite selections are scoped to the invite and a late guest triggers a rematch", async ({ page, browser }) => {
  await page.goto("/create");
  await page.getByLabel("Trip name").fill("Address invitation");
  await page.getByRole("combobox", { name: "Trip type" }).selectOption("address");
  await fillDeparture(page, "2027-04-10", "09:30", "America/Chicago");
  const venue = page.getByRole("combobox", { name: "Venue" });
  await venue.fill("event hall");
  await page.getByRole("listbox").getByRole("option").first().click();
  await page.getByRole("button", { name: "Create trip" }).click();
  await expect(page.getByRole("heading", { name: "Address invitation" })).toBeVisible();
  const organizerUrl = page.url();
  const id = new URL(organizerUrl).pathname.split("/").pop()!;
  await page.getByRole("link", { name: "Open invite" }).click();
  const invite = new URLSearchParams(new URL(page.url()).hash.slice(1)).get("invite")!;
  await page.getByRole("combobox", { name: "Join as" }).selectOption("drivers");
  await page.getByLabel("Name", { exact: true }).fill("Dana");
  await expect(page.getByLabel("Detour limit per passenger (minutes)")).toBeVisible();
  const hit = page.waitForResponse(r => r.url().endsWith("/api/guest/search"));
  await page.getByRole("combobox", { name: "Starting address" }).fill("delta");
  const reply = await (await hit).json();
  const token = reply.suggestions[0].token;
  expect(Buffer.from(token.split(".")[1], "base64url").toString()).not.toContain(id);
  const organizerAttachment = await page.request.post("/api/trips/" + id + "/drivers", {
    headers: { ...await organizerHeaders(page), "idempotency-key": crypto.randomUUID() },
    data: { name: "Dana", seatCapacity: 1, maxDetourMinutes: 15, startSelectionToken: token },
  });
  expect(organizerAttachment.status()).toBe(422);
  expect(await organizerAttachment.json()).toMatchObject({ error: { code: "LOCATION_SELECTION_INVALID" } });
  await page.getByRole("listbox").getByRole("option").first().click();
  await page.getByRole("button", { name: "Join as driver" }).click();
  await expect(page.getByText(/You joined as a driver/)).toBeVisible();

  await page.goto("/join#invite=" + invite);
  await page.getByLabel("Name", { exact: true }).fill("Pat");
  await page.getByRole("combobox", { name: "Pickup address" }).fill("pickup alpha");
  await page.getByRole("listbox").getByRole("option", { name: /Pickup Alpha —/ }).click();
  await page.getByRole("button", { name: "Join as passenger" }).click();
  await expect(page.getByText(/You joined as a passenger/)).toBeVisible();
  await page.goto(organizerUrl);
  await expect(page.getByText(/Dana \(GROUPRIDE FIXTURE — Driver Start Delta\)/)).toHaveCount(1);
  await expect(page.getByText(/Pat \(GROUPRIDE FIXTURE — Pickup Alpha\)/)).toHaveCount(1);

  const preview = page.getByRole("button", { name: "Preview", exact: true });
  const save = page.getByRole("button", { name: "Save plan", exact: true });
  const status = page.getByTestId("trip-status");
  const savedRiders = page.getByTestId("saved-assignments").getByRole("article", { name: "Dana" }).getByTestId("pickup-stop");
  await preview.click();
  await save.click();
  await expect(savedRiders).toHaveText(/Pat.*Pickup Alpha.*3 min 50 s estimated detour/);

  const lateGuest = await browser.newPage({ storageState: { cookies: [], origins: [] } });
  try {
    await lateGuest.goto(new URL(`/join#invite=${invite}`, organizerUrl).href);
    await lateGuest.getByLabel("Name", { exact: true }).fill("Brooke");
    await lateGuest.getByRole("combobox", { name: "Pickup address" }).fill("pickup bravo");
    await lateGuest.getByRole("listbox").getByRole("option", { name: /Pickup Bravo —/ }).click();
    await lateGuest.getByRole("button", { name: "Join as passenger" }).click();
    await expect(lateGuest.getByText(/You joined as a passenger/)).toBeVisible();
  } finally {
    await lateGuest.close();
  }

  await page.reload();
  await expect(status).toContainText("Needs a new plan");
  await expect(page.getByTestId("saved-assignments")).toHaveCount(0);
  await expect(page.getByText(/Brooke \(GROUPRIDE FIXTURE — Pickup Bravo\)/)).toHaveCount(1);
  await preview.click();
  await save.click();
  await expect(savedRiders).toHaveText(/Brooke.*Pickup Bravo.*1 min 4 s estimated detour/);
  await page.reload();
  // One seat. The fixture gives Bravo 239 + 344 - 519 = 64 seconds versus Alpha's 230.
  await expect(status).toContainText("Sum of pickup-stop detours: 1 min 4 s");
  await expect(savedRiders).toHaveText(/Brooke.*Pickup Bravo.*1 min 4 s estimated detour/);
  await expect(page.getByTestId("saved-unassigned")).toHaveText("Unassigned: Pat");

  const invalid = await page.goto("/join/" + crypto.randomUUID());
  expect(invalid?.status()).toBe(404);
});
