// W3 browser workflow checks via Playwright against a production build on the
// designated TEST database. Covers WF-1, WF-2, WF-3, WF-4, U-02, U-03.
// The global setup resets the test database once; each test creates its own
// trip, so tests do not interfere.

import { expect, type Page } from "@playwright/test";
import { test, freshOrganizer, legacyTrip, organizerHeaders } from "./organizer.ts";
import { fillDeparture } from "./departure.ts";

/** Create a trip from the creation form and land on its trip page. */
async function createTrip(page: Page, name: string): Promise<string> {
  await page.goto("/create");
  await page.getByLabel("Trip name").fill(name);
  await page.getByLabel("Destination").fill("Student Union");
  await fillDeparture(page, "2026-03-01", "09:30");
  await page.getByRole("button", { name: "Create trip" }).click();
  await page.waitForURL(/\/trips\/[0-9a-f-]+$/);
  const url = page.url();
  return url.slice(url.lastIndexOf("/") + 1);
}

test("a newly created trip replaces the loading screen after its initial read", async ({ page }) => {
  let reads = 0;
  await page.route(/\/api\/trips\/[0-9a-f-]+$/, route => {
    if (route.request().method() === "GET") reads += 1;
    return route.continue();
  });
  await createTrip(page, "New dashboard");
  await expect(page.getByRole("heading", { name: "New dashboard" })).toBeVisible();
  await expect(page.getByTestId("trip-status")).toHaveAttribute("data-version", "0");
  await expect(page.getByText("Loading current trip…")).toHaveCount(0);
  expect(reads).toBe(1);
});

test("the organizer can see and extend the trip deletion time", async ({ page }) => {
  await createTrip(page, "Trip retention");
  const expiry = page.getByText("Trip data expires").locator("time");
  const original = await expiry.getAttribute("datetime");
  expect(original).toBeTruthy();
  await page.getByRole("button", { name: "Extend by 24 hours" }).click();
  await expect(expiry).toHaveAttribute("datetime", new Date(Date.parse(original!) + 86_400_000).toISOString());
  await expect(page.getByTestId("trip-status")).toHaveAttribute("data-version", "0");
});

test("the organizer can rename and reschedule a trip", async ({ page }) => {
  await createTrip(page, "Original departure");
  await page.getByRole("button", { name: "Edit trip details" }).click();
  await expect(page.getByLabel("Trip name")).toHaveValue("Original departure");
  await page.getByLabel("Trip name").fill("Later departure");
  await fillDeparture(page, "2030-04-03", "10:15", "UTC");
  await page.getByRole("button", { name: "Save trip details" }).click();
  await expect(page.getByRole("heading", { name: "Later departure" })).toBeVisible();
  await expect(page.locator(".page-heading time")).toHaveAttribute("datetime", "2030-04-03T10:15:00.000Z");
  await expect(page.getByText("Trip data expires").locator("time")).toHaveAttribute("datetime", "2030-04-04T10:15:00.000Z");
});

test("a private organizer link works in a fresh browser without a workspace", async ({ page, browser }) => {
  const workspaceRequests: string[] = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname.startsWith("/api/workspace")) workspaceRequests.push(request.url());
  });
  await page.goto(`/trips/${await legacyTrip("Link-only organizer")}`);
  const organizerUrl = page.url();
  expect(workspaceRequests).toEqual([]);
  const fresh = await browser.newPage({ storageState: { cookies: [], origins: [] } });
  try {
    await fresh.goto(organizerUrl);
    await addDriver(fresh, "Dana", "north", 1);
    await addPassenger(fresh, "Alex", "east");
    await fresh.getByRole("button", { name: "Preview", exact: true }).click();
    await fresh.getByRole("button", { name: "Save plan" }).click();
    await expect(fresh.getByTestId("saved-assignments")).toContainText("Alex");
    expect(await fresh.context().cookies()).toEqual([]);
    expect((await fresh.request.post("/api/workspace", { data: { action: "bootstrap" } })).status()).toBe(404);
  } finally {
    await fresh.close();
  }
});

test("organizers can reopen saved assignments in Preview and see whether they were edited", async ({ page }) => {
  await createTrip(page, "Manual assignments");
  await addDriver(page, "Dana", "north", 1);
  await addDriver(page, "Eli", "east", 1);
  await addPassenger(page, "Alex", "east");
  const preview = page.getByTestId("preview-ready");
  const saved = page.getByTestId("saved-assignments");
  const save = page.getByRole("button", { name: "Save plan" });
  const previewDana = preview.getByRole("article", { name: "Dana" });
  const previewEli = preview.getByRole("article", { name: "Eli" });
  const savedDana = saved.getByRole("article", { name: "Dana" });
  const savedEli = saved.getByRole("article", { name: "Eli" });
  const origin = page.getByTestId("saved-plan-origin");
  const reopen = page.getByRole("button", { name: "Edit saved plan" });
  const previewUnassigned = page.getByTestId("preview-unassigned");
  const savedUnassigned = page.getByTestId("saved-unassigned");

  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await save.click();
  await expect(savedEli).toContainText("Alex");
  await expect(origin).toHaveText("Automatically generated");
  await reopen.click();
  await expect(preview).toContainText("Saved arrangement: 1 matched, cost 0");
  await save.click();
  await expect(preview).toHaveCount(0);
  await expect(origin).toHaveText("Automatically generated");
  await reopen.click();
  await expect(previewEli).toContainText("Alex");
  const alex = previewEli.getByRole("button", { name: /^Alex/ });
  await alex.click();
  await expect(alex).toHaveAttribute("aria-pressed", "true");
  await expect(previewEli.getByRole("button", { name: "Move Alex to Eli" })).toBeDisabled();
  await previewDana.click({ position: { x: 12, y: 52 } });
  await expect(previewDana).toContainText("Alex");
  await expect(preview).toContainText("Edited plan: 1 matched, cost 7");

  await previewDana.getByRole("button", { name: /^Alex/ }).dragTo(previewUnassigned);
  await expect(previewUnassigned).toHaveText("Unassigned: Alex");
  await expect(preview).toContainText("Edited plan: 0 matched, cost 0");

  await previewUnassigned.getByRole("button", { name: "Alex" }).press("Enter");
  await previewDana.getByRole("button", { name: "Move Alex to Dana" }).press("Enter");
  await expect(previewDana).toContainText("Alex");
  await save.click();
  await expect(savedDana).toContainText("Alex");
  await expect(origin).toHaveText("Manually edited");

  await expect(saved.getByRole("button")).toHaveCount(0);
  await expect(saved.locator('[draggable="true"]')).toHaveCount(0);
  await expect(savedUnassigned.getByRole("button")).toHaveCount(0);
  await expect(preview).toHaveCount(0);

  await reopen.click();
  await expect(preview).toContainText("Saved arrangement: 1 matched, cost 7");
  await expect(previewDana).toContainText("Alex");
  await expect(savedDana).toContainText("Alex");
  await previewDana.getByRole("button", { name: /^Alex/ }).dragTo(previewUnassigned);
  await expect(previewUnassigned).toHaveText("Unassigned: Alex");
  await expect(savedDana).toContainText("Alex");
  await save.click();
  await expect(savedUnassigned).toHaveText("Unassigned: Alex");
  await page.reload();
  await expect(savedUnassigned).toHaveText("Unassigned: Alex");
  await expect(origin).toHaveText("Manually edited");
  await expect(savedUnassigned.getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Edit passenger Alex" })).toBeVisible();
});

test("participant toggles rematch Preview and retain exclusions in a reopened saved plan", async ({ page }) => {
  await createTrip(page, "Plan participation");
  await addDriver(page, "Dana", "north", 1);
  await addDriver(page, "Eli", "east", 1);
  await addPassenger(page, "Alex", "east");
  await addPassenger(page, "Pat", "north");
  const previewCards = page.getByTestId("preview-assignments");
  const savedCards = page.getByTestId("saved-assignments");
  const drivers = page.getByRole("region", { name: "Drivers", exact: true });
  const passengers = page.getByRole("region", { name: "Passengers", exact: true });
  const eliSwitch = drivers.getByRole("switch", { name: "Include driver Eli in preview" });
  const patSwitch = passengers.getByRole("switch", { name: "Include passenger Pat in preview" });
  const alexSwitch = passengers.getByRole("switch", { name: "Include passenger Alex in preview" });
  const matchRequests: string[] = [];
  page.on("request", request => {
    if (request.method() === "POST" && request.url().includes("/match/")) matchRequests.push(new URL(request.url()).pathname);
  });

  await expect(eliSwitch).toBeEnabled();
  await expect(eliSwitch).toBeChecked();
  await expect(patSwitch).toBeChecked();
  await eliSwitch.press("Space");
  await patSwitch.click();
  await alexSwitch.click();
  await expect(alexSwitch).not.toBeChecked();
  await alexSwitch.click();
  await expect(alexSwitch).toBeChecked();
  await expect(previewCards).toHaveCount(0);
  expect(matchRequests).toEqual([]);
  const firstRequest = page.waitForRequest(req => req.method() === "POST" && req.url().endsWith("/match/participants"));
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  expect((await firstRequest).postDataJSON()).toMatchObject({
    exclusions: { driverIds: [expect.any(String)], passengerIds: [expect.any(String)] },
  });
  await expect(eliSwitch).not.toBeChecked();
  await expect(previewCards.getByRole("article", { name: "Dana" })).toContainText("Alex");
  await expect(previewCards.getByRole("article", { name: "Eli" })).toHaveCount(0);
  await expect(page.getByTestId("preview-excluded")).toHaveText("Excluded: Eli, Pat");
  expect(matchRequests).toHaveLength(1);

  await patSwitch.press("Space");
  await expect(patSwitch).toBeChecked();
  await expect(patSwitch).toBeFocused();
  await expect(page.getByTestId("preview-unassigned")).toHaveText("Unassigned: Alex");
  await patSwitch.click();
  await expect(patSwitch).not.toBeChecked();
  await expect(previewCards.getByRole("article", { name: "Dana" })).toContainText("Alex");
  await expect(page.getByTestId("preview-excluded")).toHaveText("Excluded: Eli, Pat");
  await expect(page.getByTestId("preview-unassigned")).toHaveText("Unassigned: none");
  await page.getByRole("button", { name: "Save plan" }).click();
  await expect(page.getByTestId("saved-excluded")).toHaveText("Excluded: Eli, Pat");
  await page.reload();
  await expect(page.getByTestId("saved-excluded")).toHaveText("Excluded: Eli, Pat");
  await expect(eliSwitch).toBeEnabled();
  await expect(patSwitch).toBeEnabled();
  await expect(eliSwitch).toBeChecked();
  await expect(patSwitch).toBeChecked();
  await expect(page.getByRole("button", { name: "Edit driver Eli" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit passenger Pat" })).toBeVisible();
  await page.getByRole("button", { name: "Edit saved plan" }).click();
  await eliSwitch.click();
  await expect(eliSwitch).toBeChecked();
  await expect(previewCards.getByRole("article", { name: "Eli" })).toContainText("Alex");
  await patSwitch.click();
  await expect(patSwitch).toBeChecked();
  await expect(previewCards.getByRole("article", { name: "Dana" })).toContainText("Pat");
  await expect(page.getByTestId("preview-excluded")).toHaveCount(0);
  await expect(savedCards.getByRole("article", { name: "Dana" })).toContainText("Alex");
});

test("discard a preview, clear a saved plan, and protect a replacement plan from stale clears", async ({ page }) => {
  const tripId = await createTrip(page, "Clear assignments");
  await addDriver(page, "Dana", "north", 1);
  await addPassenger(page, "Alex", "east");
  const preview = page.getByRole("button", { name: "Preview", exact: true });
  const save = page.getByRole("button", { name: "Save plan" });
  const saved = page.getByTestId("saved-assignments");
  await preview.click();
  await expect(page.getByText("Preview ready to review.")).toBeVisible();
  await page.getByRole("button", { name: "Discard preview" }).click();
  await expect(save).toBeDisabled();
  await expect(page.getByTestId("preview-ready")).toHaveCount(0);

  await preview.click();
  await save.click();
  await expect(saved.getByRole("article", { name: "Dana" })).toContainText("Alex");
  const clear = page.getByRole("button", { name: "Clear plan" });
  page.once("dialog", dialog => void dialog.dismiss());
  await clear.click();
  await expect(saved.getByRole("article", { name: "Dana" })).toContainText("Alex");

  const route = `/api/trips/${tripId}/match/clear`;
  const request = page.waitForRequest(req => req.url().endsWith(route) && req.method() === "POST");
  page.once("dialog", dialog => void dialog.accept());
  await clear.click();
  const original = await request;
  await expect(page.getByTestId("trip-status")).toContainText("Needs a new plan");
  await expect(saved).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("trip-status")).toContainText("Needs a new plan");
  await expect(saved).toHaveCount(0);
  await expect(page.getByText(/Dana \(north\) seats 1/)).toBeVisible();
  await expect(page.getByText(/Alex \(east\)/)).toBeVisible();

  await preview.click();
  await save.click();
  await expect(saved.getByRole("article", { name: "Dana" })).toContainText("Alex");
  const data = original.postDataJSON();
  const key = original.headers()["idempotency-key"];
  const replay = await page.request.post(route, { headers: { ...await organizerHeaders(page), "idempotency-key": key }, data });
  expect(replay.status()).toBe(200);
  expect(await replay.json()).toMatchObject({ operation: { key, outcome: "applied" } });
  const stale = await page.request.post(route, { headers: { ...await organizerHeaders(page), "idempotency-key": crypto.randomUUID() }, data });
  expect(stale.status()).toBe(409);
  expect(await stale.json()).toMatchObject({ error: { code: "STALE_VERSION" } });
  await page.reload();
  await expect(saved.getByRole("article", { name: "Dana" })).toContainText("Alex");
});

test("edit zone participants in place and invalidate the saved plan only when details change", async ({ page }) => {
  const tripId = await createTrip(page, "Edit zone participants");
  await addDriver(page, "Dana", "north", 1);
  await addPassenger(page, "Alex", "east");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await page.getByRole("button", { name: "Save plan" }).click();
  const saved = page.getByTestId("saved-assignments");
  await expect(saved.getByRole("article", { name: "Dana" })).toContainText("Alex");
  const before = await version(page);
  const driver = page.getByRole("form", { name: "Edit driver details" });
  await page.getByRole("button", { name: "Edit driver Dana" }).click();
  await driver.getByRole("button", { name: "Save changes" }).click();
  await expect(driver).toHaveCount(0);
  await expect(page.getByTestId("trip-status")).toHaveAttribute("data-version", String(before));
  await expect(saved.getByRole("article", { name: "Dana" })).toContainText("Alex");

  await page.getByRole("button", { name: "Edit driver Dana" }).click();
  await driver.getByLabel("Name").fill("Dani");
  await driver.getByRole("combobox", { name: "Pickup zone" }).selectOption("west");
  await driver.getByLabel("Seats available").fill("2");
  await driver.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText(/Dani \(west\) seats 2/)).toBeVisible();
  await expect(saved).toHaveCount(0);

  await page.getByRole("button", { name: "Edit passenger Alex" }).click();
  const passenger = page.getByRole("form", { name: "Edit passenger details" });
  await passenger.getByLabel("Name").fill("Avery");
  await passenger.getByRole("combobox", { name: "Pickup zone" }).selectOption("south");
  await passenger.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText(/Avery \(south\)/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Dani \(west\) seats 2/)).toBeVisible();
  await expect(page.getByText(/Avery \(south\)/)).toBeVisible();
  await expect(page.getByTestId("trip-status")).toHaveAttribute("data-version", String(before + 2));
  const response = await page.request.get(`/api/trips/${tripId}`, { headers: await organizerHeaders(page) });
  const roster = await response.json();
  expect(roster.drivers).toHaveLength(1);
  expect(roster.requests).toHaveLength(1);
  expect(roster.assignments).toEqual([]);
});

/** Current trip version parsed from the status line. */
async function version(page: Page): Promise<number> {
  const value = await page.getByTestId("trip-status").getAttribute("data-version");
  return value === null ? -1 : Number(value);
}

async function addDriver(page: Page, name: string, zone: string, seats: number): Promise<void> {
  const before = await version(page);
  await page.getByLabel("driver name").fill(name);
  await page.getByLabel("driver zone").selectOption(zone);
  await page.getByLabel("driver seats").fill(String(seats));
  await page.getByTestId("driver-form").getByRole("button", { name: "Add driver" }).click();
  // Wait until the registration lands (version advances and no pending op).
  await expect(page.getByTestId("trip-status")).toHaveAttribute("data-version", String(before + 1));
  await expect(page.getByText(/Pending operation/)).toHaveCount(0);
}

async function addPassenger(page: Page, name: string, zone: string): Promise<void> {
  const before = await version(page);
  await page.getByLabel("passenger name").fill(name);
  await page.getByLabel("passenger zone").selectOption(zone);
  await page.getByTestId("passenger-form").getByRole("button", { name: "Add passenger" }).click();
  await expect(page.getByTestId("trip-status")).toHaveAttribute("data-version", String(before + 1));
  await expect(page.getByText(/Pending operation/)).toHaveCount(0);
}

test("preview and saved plans group passenger rows by driver", async ({ page }) => {
  await createTrip(page, "Driver cards");
  await addDriver(page, "Dana", "north", 2);
  await addDriver(page, "Eli", "north", 1);
  await addDriver(page, "Sam", "north", 0);
  const passengerNames = ["Alex", "Brooke", "Casey", "Jo" + "n".repeat(65)];
  for (const name of passengerNames) await addPassenger(page, name, "north");
  const drivers = page.getByRole("region", { name: "Drivers", exact: true });
  const passengers = page.getByRole("region", { name: "Passengers", exact: true });
  const driverStyles = await drivers.locator(".roster-row").first().evaluate(row => ({
    height: row.getBoundingClientRect().height,
    color: getComputedStyle(row).backgroundColor,
  }));
  const passengerStyles = await passengers.locator(".roster-row").first().evaluate(row => ({
    height: row.getBoundingClientRect().height,
    color: getComputedStyle(row).backgroundColor,
  }));
  expect(driverStyles.height).toBeLessThan(54);
  expect(passengerStyles.height).toBeLessThan(54);
  expect(driverStyles.color).not.toBe(passengerStyles.color);
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const preview = page.getByTestId("preview-assignments");
  const saved = page.getByTestId("saved-assignments");
  for (const plan of [preview, saved]) {
    if (plan === saved) await page.getByRole("button", { name: "Save plan" }).click();
    await expect(plan.getByRole("article")).toHaveCount(3);
    await expect(plan.getByRole("article", { name: "Dana" }).getByRole("listitem")).toHaveCount(2);
    await expect(plan.getByRole("article", { name: "Eli" }).getByRole("listitem")).toHaveCount(1);
    await expect(plan.getByRole("article", { name: "Sam" })).toContainText("No passengers assigned.");
  }
  const rows = await saved.getByRole("listitem").allTextContents();
  const names = await saved.locator(".plan-passenger-name").allTextContents();
  expect(names).toHaveLength(3);
  const missing = passengerNames.filter(name => !names.includes(name));
  expect(missing).toHaveLength(1);
  await expect(page.getByTestId("saved-unassigned")).toHaveText(`Unassigned: ${missing[0]}`);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(saved.getByRole("listitem")).toHaveText(rows);
  const boxes = await saved.getByRole("article").evaluateAll(cards => cards.map(card => {
    const { left, top, right } = card.getBoundingClientRect();
    return { left, top, right };
  }));
  expect(boxes[0].left).toBe(boxes[1].left);
  expect(boxes[0].top).toBeLessThan(boxes[1].top);
  expect(boxes.every(box => box.right <= 390)).toBe(true);
  await expect(passengers.getByRole("button", { name: `Edit passenger ${passengerNames[3]}` })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test("WF-1 / WF-4: create → register → preview → save → reload shows 1 match at cost 7", async ({ page }) => {
  await createTrip(page, "WF Browser Trip");
  // WF-4 directional fixture: North driver, East passenger -> cost 7.
  await addDriver(page, "Dana", "north", 1);
  await expect(page.getByText(/Dana \(north\) seats 1/)).toBeVisible();
  await addPassenger(page, "Pat", "east");
  await expect(page.getByText(/Pat \(east\)/)).toBeVisible();

  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.getByTestId("preview-ready")).toBeVisible();
  // ISSUE-024: the visible preview shows the named pairing and cost BEFORE save.
  await expect(page.getByTestId("preview-assignments").getByRole("article", { name: "Dana" }).getByRole("listitem"))
    .toHaveText(/Pat.*cost 7/);
  await expect(page.getByTestId("preview-unassigned")).toContainText("none");

  await page.getByRole("button", { name: "Save plan" }).click();
  // After commit + refresh, the trip is assigned with 1 match at total cost 7.
  await expect(page.getByTestId("trip-status")).toContainText("Plan saved");
  await expect(page.getByTestId("trip-status")).toContainText("Matched: 1");
  await expect(page.getByTestId("trip-status")).toContainText("Total cost: 7");

  // Reload: the saved plan persists, with the named pairing visible (ISSUE-024).
  await page.reload();
  await expect(page.getByTestId("trip-status")).toContainText("Plan saved");
  await expect(page.getByTestId("trip-status")).toContainText("Total cost: 7");
  await expect(page.getByTestId("saved-assignments").getByRole("article", { name: "Dana" }).getByRole("listitem"))
    .toHaveText(/Pat.*cost 7/);
});

test("ISSUE-021: blocked storage sends zero creation requests; a lost creation retries to one trip", async ({ browser, organizerState }) => {
  // Part 1: with storage writes blocked, the create form must not transmit.
  const blockedContext = await browser.newContext({ storageState: organizerState });
  await blockedContext.addInitScript(() => {
    const blocked = () => {
      throw new DOMException("blocked", "QuotaExceededError");
    };
    Object.defineProperty(window, "sessionStorage", {
      configurable: true,
      get() {
        return { getItem: () => null, setItem: blocked, removeItem: blocked } as unknown as Storage;
      },
    });
  });
  const blockedPage = await blockedContext.newPage();
  try {
    let creationRequests = 0;
    await blockedPage.route("**/api/trips", (route) => {
      creationRequests += 1;
      return route.continue();
    });
    await blockedPage.goto("/create");
    await blockedPage.getByLabel("Trip name").fill("Blocked Trip");
    await blockedPage.getByLabel("Destination").fill("Union");
    await fillDeparture(blockedPage, "2026-03-01", "09:30");
    // The submit button is disabled under blocked storage; force the handler
    // and confirm no request was transmitted.
    await expect(blockedPage.getByRole("button", { name: /Create trip/ })).toBeDisabled();
    expect(creationRequests).toBe(0);
  } finally {
    await blockedContext.close();
  }

  // Part 2: let the first POST COMMIT on the server, suppress its reply, then
  // retry the ORIGINAL key and verify the receipt replays to exactly one trip
  // (one durable effect). This exercises a true lost-acknowledgement, not an
  // aborted-before-server request.
  const context = await browser.newContext({ storageState: organizerState });
  const page = await context.newPage();
  try {
    let firstKey: string | undefined;
    let committedId: string | undefined;
    const seenKeys = new Set<string>();
    await page.route("**/api/trips", async (route) => {
      const key = route.request().headers()["idempotency-key"];
      seenKeys.add(key);
      if (firstKey === undefined) {
        firstKey = key;
        // Forward to the server so the trip really commits and capture its id,
        // then hide that success from the browser behind a retainable 503 (an
        // unfinalized outcome). The server committed; the client keeps the op.
        const response = await route.fetch();
        committedId = ((await response.json()) as { id: string }).id;
        await route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ error: { code: "DATABASE_UNAVAILABLE", message: "unavailable", requestId: "r" } }),
        });
      } else {
        await route.continue();
      }
    });
    await page.goto("/create");
    await page.getByLabel("Trip name").fill("Lost Create");
    await page.getByLabel("Destination").fill("Union");
    await fillDeparture(page, "2026-03-01", "09:30");
    await page.getByRole("button", { name: "Create trip" }).click();
    // The pending banner also appears before the POST completes. Wait for the
    // simulated 503 to reach the browser before inspecting the committed id.
    await expect(page.getByText("Outcome unknown. Retry the same creation.", { exact: true })).toBeVisible();
    await expect(page.getByText(/unresolved creation/i)).toBeVisible();
    expect(committedId).toBeDefined();

    // Retry the original key: the idempotent receipt replays to the SAME trip.
    await page.getByRole("button", { name: "Retry creation" }).click();
    await page.waitForURL(/\/trips\/[0-9a-f-]+$/);
    const url = page.url();
    expect(url.slice(url.lastIndexOf("/") + 1)).toBe(committedId);
    // Exactly one durable effect: only the original key was ever transmitted
    // (both the first POST and the retry), and the retry resolved to the SAME
    // trip id. One key + idempotent receipt replay = one created trip.
    expect(seenKeys.size).toBe(1);
    expect([...seenKeys][0]).toBe(firstKey);
    expect(url.slice(url.lastIndexOf("/") + 1)).toBe(committedId);
    // The committed trip is readable and at version 0 (a fresh, single create).
    const snapshot = await page.request.get(`/api/trips/${committedId}`, { headers: await organizerHeaders(page) }).then((r) => r.json());
    expect((snapshot as { version: number }).version).toBe(0);
  } finally {
    await context.close();
  }
});

test("ISSUE-021: creation is blocked when another operation already owns the tab slot", async ({ browser, organizerState }) => {
  const context = await browser.newContext({ storageState: organizerState });
  const page = await context.newPage();
  try {
    // Seed an old tab slot after hydration, then reload into the v2 workflow.
    await page.goto("/create");
    await expect(page.getByRole("button", { name: "Create trip" })).toBeEnabled();
    await page.evaluate(() => {
      sessionStorage.setItem(
        "groupride.pending.v1",
        JSON.stringify({
          key: "11111111-1111-4111-8111-111111111111",
          method: "PATCH",
          canonicalRoute: "/api/trips/31111111-1111-4111-8111-111111111111/drivers/41111111-1111-4111-8111-111111111111",
          normalizedBody: { baseVersion: 0, active: false },
          tripId: "31111111-1111-4111-8111-111111111111",
        }),
      );
    });
    const before = await page.evaluate(() => sessionStorage.getItem("groupride.pending.v1"));

    let creationRequests = 0;
    await page.route("**/api/trips", (route) => {
      creationRequests += 1;
      return route.continue();
    });
    await page.reload();
    await page.getByLabel("Trip name").fill("Should Not Create");
    await page.getByLabel("Destination").fill("Union");
    await fillDeparture(page, "2026-03-01", "09:30");
    // The create button is disabled while the slot is owned by another op.
    await expect(page.getByRole("button", { name: /Create trip/ })).toBeDisabled();
    await expect(page.getByText(/Another operation is unresolved/i)).toBeVisible();

    // No creation POST was sent and the stored recovery record is unchanged.
    expect(creationRequests).toBe(0);
    const after = await page.evaluate(() => sessionStorage.getItem("groupride.pending.v1"));
    expect(JSON.parse(after!)).toEqual({ version: 2, scope: "legacy-unbound", operation: JSON.parse(before!) });
  } finally {
    await context.close();
  }
});

test("ISSUE-021: a trip mutation is blocked and does not overwrite a pending creation", async ({ page }) => {
  // Create a trip normally, then seed the slot with a pending CREATION (as if
  // Home has an unresolved create), and attempt a registration on the trip page.
  const tripId = await createTrip(page, "Occupied Slot Trip");
  await page.evaluate(() => {
    sessionStorage.setItem(
      "groupride.pending.v1",
      JSON.stringify({
        key: "22222222-2222-4222-8222-222222222222",
        method: "POST",
        canonicalRoute: "/api/trips",
        normalizedBody: { name: "Pending", destinationLabel: "D", departAt: "2026-03-01T09:30:00+00:00" },
        tripId: null,
      }),
    );
  });
  const before = await page.evaluate(() => sessionStorage.getItem("groupride.pending.v1"));

  let driverPosts = 0;
  await page.route("**/api/trips/*/drivers", (route) => {
    driverPosts += 1;
    return route.continue();
  });
  await page.getByLabel("driver name").fill("Blocked");
  await page.getByLabel("driver zone").selectOption("north");
  await page.getByTestId("driver-form").getByRole("button", { name: "Add driver" }).click();

  // The registration is refused: no POST, the creation slot is intact.
  await expect(page.getByText(/another operation is unresolved/i)).toBeVisible();
  expect(driverPosts).toBe(0);
  const after = await page.evaluate(() => sessionStorage.getItem("groupride.pending.v1"));
  expect(JSON.parse(after!)).toEqual({ version: 2, scope: "legacy-unbound", operation: JSON.parse(before!) });
  void tripId;
});

test("ISSUE-022: a blank registration name is rejected locally with zero POSTs; a corrected submit succeeds", async ({ page }) => {
  await createTrip(page, "Validation Trip");
  let passengerPosts = 0;
  await page.route("**/api/trips/*/requests", (route) => {
    passengerPosts += 1;
    return route.continue();
  });

  // A whitespace-only name is rejected in the form before any request.
  await page.getByLabel("passenger name").fill("   ");
  await page.getByLabel("passenger zone").selectOption("north");
  await page.getByTestId("passenger-form").getByRole("button", { name: "Add passenger" }).click();
  await expect(page.getByTestId("passenger-form").getByRole("alert")).toContainText(/1.80 characters/i);
  expect(passengerPosts).toBe(0);
  // No pending operation was created, so the tab is not stranded.
  await expect(page.getByText(/Pending operation/)).toHaveCount(0);

  // A corrected submission succeeds.
  await page.getByLabel("passenger name").fill("Valid Rider");
  await page.getByTestId("passenger-form").getByRole("button", { name: "Add passenger" }).click();
  await expect(page.getByText(/Valid Rider \(north\)/)).toBeVisible();
  expect(passengerPosts).toBe(1);
});

test("ISSUE-022: an over-length passenger name is rejected locally with zero POSTs; a corrected submit succeeds", async ({ page }) => {
  await createTrip(page, "Long Name Trip");
  let posts = 0;
  await page.route("**/api/trips/*/requests", (route) => {
    posts += 1;
    return route.continue();
  });
  // 81 characters exceeds the 80 code-point participant-name limit.
  await page.getByLabel("passenger name").fill("a".repeat(81));
  await page.getByLabel("passenger zone").selectOption("north");
  await page.getByTestId("passenger-form").getByRole("button", { name: "Add passenger" }).click();
  await expect(page.getByTestId("passenger-form").getByRole("alert")).toContainText(/1.80 characters/i);
  expect(posts).toBe(0);
  await expect(page.getByText(/Pending operation/)).toHaveCount(0);

  await page.getByLabel("passenger name").fill("Short Name");
  await page.getByTestId("passenger-form").getByRole("button", { name: "Add passenger" }).click();
  await expect(page.getByText(/Short Name \(north\)/)).toBeVisible();
  expect(posts).toBe(1);
});

test("departure handles daylight-saving gaps and sends the selected UTC instant", async ({ page }) => {
  const departures: string[] = [];
  await page.route("**/api/trips", (route) => {
    departures.push(route.request().postDataJSON().departAt);
    return route.continue();
  });
  await page.goto("/create");
  await page.getByLabel("Trip name").fill("Clock change trip");
  await page.getByLabel("Destination").fill("Union");

  await fillDeparture(page, "2026-03-08", "02:30", "America/Chicago");
  await expect(page.getByRole("group", { name: "Departure" }).getByRole("alert")).toContainText("unavailable in the selected time zone");
  await page.getByRole("button", { name: "Create trip" }).click();
  expect(departures).toEqual([]);
  expect(await page.evaluate(() => sessionStorage.getItem("groupride.pending.v1"))).toBeNull();

  await fillDeparture(page, "2026-11-01", "01:30", "America/Chicago");
  const occurrence = page.getByRole("combobox", { name: /This time occurs twice/ });
  await expect(occurrence.getByRole("option")).toHaveCount(3);
  await page.getByRole("button", { name: "Create trip" }).click();
  expect(departures).toEqual([]);
  await occurrence.selectOption("2026-11-01T07:30:00.000Z");
  await page.getByRole("button", { name: "Create trip" }).click();
  await page.waitForURL(/\/trips\/[0-9a-f-]+$/);
  expect(departures).toEqual(["2026-11-01T07:30:00.000Z"]);
  await expect(page.locator(".page-heading time")).toHaveAttribute("datetime", "2026-11-01T07:30:00.000Z");
});

test("WF-2: editing available seats clears the plan and rematch saves a valid replacement", async ({ page }) => {
  await createTrip(page, "Rematch Trip");
  await addDriver(page, "Drew", "north", 2);
  await addPassenger(page, "Ira", "north");
  await addPassenger(page, "Jo", "north");

  await page.getByRole("button", { name: "Preview" }).click();
  await page.getByRole("button", { name: "Save plan" }).click();
  await expect(page.getByTestId("trip-status")).toContainText("Plan saved");
  await expect(page.getByTestId("trip-status")).toContainText("Matched: 2");

  await page.getByRole("button", { name: "Edit driver Drew" }).click();
  const edit = page.getByRole("form", { name: "Edit driver details" });
  await edit.getByLabel("Seats available").fill("1");
  await edit.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByTestId("trip-status")).toContainText("Needs a new plan");
  await expect(page.getByTestId("trip-status")).toContainText("Matched: 0");

  // Manual rematch respects the reduced capacity (one seat -> one match).
  await page.getByRole("button", { name: "Preview" }).click();
  await page.getByRole("button", { name: "Save plan" }).click();
  await expect(page.getByTestId("trip-status")).toContainText("Plan saved");
  await expect(page.getByTestId("trip-status")).toContainText("Matched: 1");

  // ISSUE-024 evidence: assert the ACTUAL unmatched rider by name. Exactly one
  // of Ira/Jo is assigned and the other is unassigned; derive from the view.
  const assigned = page.getByTestId("saved-assignments").locator(".plan-passenger-name");
  await expect(assigned).toHaveCount(1);
  const name = await assigned.textContent();
  expect(["Ira", "Jo"]).toContain(name);
  await expect(page.getByTestId("saved-unassigned")).toHaveText(
    name === "Ira" ? "Unassigned: Jo" : "Unassigned: Ira",
  );
});

test("WF-3: two organizer clients, stale commit gives a review/refresh flow without silent overwrite", async ({ browser, organizerState }) => {
  const contextA = await browser.newContext({ storageState: organizerState });
  const contextB = await browser.newContext({ storageState: organizerState });
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();
  try {
    const tripId = await createTrip(pageA, "Two Session Trip");
    await addDriver(pageA, "Alex", "north", 1);
    await addPassenger(pageA, "Bo", "east");

    // Both clients open the same trip and preview the same version.
    await pageB.goto(`/trips/${tripId}`);
    await expect(pageB.getByTestId("trip-status")).toHaveAttribute("data-version", "2");
    await pageA.getByRole("button", { name: "Preview" }).click();
    await expect(pageA.getByTestId("preview-ready")).toBeVisible();
    await pageB.getByRole("button", { name: "Preview" }).click();
    await expect(pageB.getByTestId("preview-ready")).toBeVisible();

    // Session A commits successfully.
    await pageA.getByRole("button", { name: "Save plan" }).click();
    await expect(pageA.getByTestId("trip-status")).toContainText("Plan saved");

    // Session B's commit is now stale: it must be rejected with a review prompt,
    // not silently overwrite A's plan.
    await pageB.getByRole("button", { name: "Save plan" }).click();
    await expect(pageB.getByText("The trip changed. Review the refreshed state and resubmit.")).toBeVisible();
    // B's preview was cleared and Commit is disabled until it reviews anew.
    await expect(pageB.getByRole("button", { name: "Save plan" })).toBeDisabled();
  } finally {
    await contextA.close();
    await contextB.close();
  }
});

test("inactive drivers and passengers disappear from the dashboard and stay hidden after reload", async ({ page }) => {
  const tripId = await createTrip(page, "Active roster");
  await addDriver(page, "Dana", "north", 1);
  await addPassenger(page, "Alex", "east");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByText("No active drivers.")).toBeVisible();
  await expect(page.getByText(/Dana \(north\)/)).toHaveCount(0);
  await expect(page.getByText(/Alex \(east\)/)).toBeVisible();
  await page.getByRole("button", { name: "Withdraw" }).click();
  await expect(page.getByText("No active passengers.")).toBeVisible();
  await expect(page.getByText(/Alex \(east\)/)).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("No active drivers.")).toBeVisible();
  await expect(page.getByText("No active passengers.")).toBeVisible();
  const response = await page.request.get(`/api/trips/${tripId}`, { headers: await organizerHeaders(page) });
  expect(await response.json()).toMatchObject({
    drivers: [{ name: "Dana", active: false }],
    requests: [{ name: "Alex", active: false }],
  });
});

test("U-02: reload replays the exact registration receipt after a withdrawal", async ({ page }) => {
  const tripId = await createTrip(page, "Pending Reload Trip");
  const trip = `/api/trips/${tripId}`;
  const route = `${trip}/requests`;
  const passenger = { name: "Lee", zoneId: "north" };
  const pendingSlot = () => page.evaluate(() => sessionStorage.getItem("groupride.pending.v1"));
  let originalReceipt!: { id: string; mutationVersion: number; operation: { key: string; outcome: string } };

  // Commit the first POST and replace its reply before the page sees it.
  await page.route(route, async (intercept) => {
    const committed = await intercept.fetch();
    expect(committed.status()).toBe(201);
    expect(committed.headers()["idempotency-replayed"]).toBeUndefined();
    originalReceipt = await committed.json();
    await intercept.fulfill({ status: 503, json: { error: { code: "DATABASE_UNAVAILABLE" } } });
  }, { times: 1 });
  await page.getByLabel("passenger name").fill(passenger.name);
  await page.getByLabel("passenger zone").selectOption(passenger.zoneId);
  const [first] = await Promise.all([
    page.waitForRequest(route),
    page.getByTestId("passenger-form").getByRole("button", { name: "Add passenger" }).click(),
  ]);
  await expect(page.getByText("Outcome unknown. Retry the same operation.", { exact: true })).toBeVisible();
  const key = first.headers()["idempotency-key"];
  expect(first.method()).toBe("POST");
  expect(first.postDataJSON()).toEqual(passenger);
  expect(originalReceipt).toMatchObject({ id: expect.any(String), mutationVersion: 1, operation: { key, outcome: "applied" } });
  const stored = await pendingSlot();
  expect(JSON.parse(stored!)).toEqual({ version: 2, scope: "organizer", organizerId: expect.any(String),
    operation: { key, tripId, method: "POST", canonicalRoute: route, normalizedBody: passenger } });

  // A separate client withdraws the committed passenger while the tab is uncertain.
  const withdrawal = await page.request.patch(`${route}/${originalReceipt.id}`, {
    headers: { ...await organizerHeaders(page), "idempotency-key": crypto.randomUUID() },
    data: { baseVersion: originalReceipt.mutationVersion, active: false },
  });
  expect(withdrawal.status()).toBe(200);
  const withdrawn = await (await page.request.get(trip, { headers: await organizerHeaders(page) })).json();
  expect(withdrawn).toMatchObject({ version: 2, requests: [{ ...passenger, id: originalReceipt.id, active: false }] });

  await page.reload();
  await expect(page.getByText(/Pending operation/)).toBeVisible();
  expect(await pendingSlot()).toBe(stored);
  const [replay] = await Promise.all([
    page.waitForResponse(route, { timeout: 5000 }),
    page.getByRole("button", { name: "Retry" }).click(),
  ]);
  expect(replay.request().method()).toBe("POST");
  expect(replay.request().headers()["idempotency-key"]).toBe(key);
  expect(replay.request().postData()).toBe(first.postData());
  expect(replay.status()).toBe(201);
  expect(replay.headers()["idempotency-replayed"]).toBe("true");
  expect(await replay.json()).toEqual(originalReceipt);
  await expect(page.getByText(/Pending operation/)).toHaveCount(0);
  expect(await pendingSlot()).toBeNull();
  await expect(page.getByText("No active passengers.")).toBeVisible();
  await expect(page.getByText(/Lee \(north\)/)).toHaveCount(0);
  expect(await (await page.request.get(trip, { headers: await organizerHeaders(page) })).json()).toEqual(withdrawn);
});

test("ISSUE-022: only a receipt-backed matching-key terminal response resolves a pending op", async ({ page }) => {
  const tripId = await createTrip(page, "Receipt Rules Trip");
  await addDriver(page, "Mel", "north", 2);

  // Case 1: a mismatched-key 200 must NOT clear the pending op.
  await page.route("**/api/trips/*/requests", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ id: "x", mutationVersion: 99, operation: { key: "00000000-0000-4000-8000-0000000000ff", outcome: "applied" } }),
    });
  });
  await page.getByLabel("passenger name").fill("Nia");
  await page.getByLabel("passenger zone").selectOption("north");
  await page.getByTestId("passenger-form").getByRole("button", { name: "Add passenger" }).click();
  // The reply names a different key, so the operation is retained (unknown).
  await expect(page.getByText(/Pending operation/)).toBeVisible();
  const stored = await page.evaluate(() => sessionStorage.getItem("groupride.pending.v1"));
  expect(stored).not.toBeNull();
  await page.unroute("**/api/trips/*/requests");

  // Case 2: a receipt-backed matching-key 200 resolves it. Retry replays the
  // real request; the pending banner clears and Nia is added once.
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText(/Nia \(north\)/)).toBeVisible();
  await expect(page.getByText(/Pending operation/)).toHaveCount(0);
  const clearedSlot = await page.evaluate(() => sessionStorage.getItem("groupride.pending.v1"));
  expect(clearedSlot).toBeNull();
  void tripId;
});

test("U-03: unavailable session storage blocks mutations before sending; reads/preview still work", async ({ browser, organizerState }) => {
  const context = await browser.newContext({ storageState: organizerState });
  // Make sessionStorage writes throw in every document of this context.
  await context.addInitScript(() => {
    const blocked = () => {
      throw new DOMException("blocked", "QuotaExceededError");
    };
    Object.defineProperty(window, "sessionStorage", {
      configurable: true,
      get() {
        return { getItem: () => null, setItem: blocked, removeItem: blocked } as unknown as Storage;
      },
    });
  });
  const page = await context.newPage();
  try {
    // Create the trip via the API directly (creation also needs storage-free
    // flow); then open its page in the storage-blocked context.
    await page.goto("/create");
    const created = await page.request.post("/api/trips", {
      headers: { ...await organizerHeaders(page), "idempotency-key": crypto.randomUUID() },
      data: { name: "No Storage Trip", destinationLabel: "Union", departAt: "2026-03-01T09:30:00+00:00" },
    });
    const { id } = (await created.json()) as { id: string };
    await page.request.post(`/api/trips/${id}/drivers`, {
      headers: { ...await organizerHeaders(page), "idempotency-key": crypto.randomUUID() },
      data: { name: "Sky", zoneId: "north", seatCapacity: 1 },
    });
    await page.request.post(`/api/trips/${id}/requests`, {
      headers: { ...await organizerHeaders(page), "idempotency-key": crypto.randomUUID() },
      data: { name: "Robin", zoneId: "east" },
    });

    await page.goto(`/trips/${id}`);
    // The storage-blocked banner is shown (scope to the text to avoid matching
    // Next's route-announcer, which also has role=alert).
    await expect(page.getByText(/Session storage unavailable/i)).toBeVisible();

    // Reads work: the roster is visible.
    await expect(page.getByText(/Sky \(north\)/)).toBeVisible();
    // Preview (a read, non-keyed) still works.
    await page.getByRole("button", { name: "Preview" }).click();
    await expect(page.getByTestId("preview-ready")).toBeVisible();

    // A keyed mutation is blocked before sending: the cancel button triggers a
    // blocked message and no driver is canceled.
    await page.getByRole("button", { name: "Cancel" }).first().click();
    await expect(
      page.getByText("Session storage is unavailable; mutations are blocked. Reads and previews still work."),
    ).toBeVisible();
    await expect(page.getByText(/Sky \(north\)/)).toBeVisible(); // still active
  } finally {
    await context.close();
  }
});

for (const committed of [false, true]) {
  test(`ISSUE-202: recover a ${committed ? "committed" : "never-sent"} legacy write after claiming in another tab`, async ({ page }) => {
    const id = await legacyTrip("Separate tab claim");
    const route = `/api/trips/${id}/drivers`;
    const slot = "groupride.pending.v1";
    await page.goto(`/trips/${id}`);
    await expect(page.getByRole("button", {name:"Claim trip",exact:true})).toBeVisible();
    let key = "";
    let body: unknown;
    await page.route("**" + route, async intercepted => {
      key = intercepted.request().headers()["idempotency-key"];
      body = intercepted.request().postDataJSON();
      if (committed) expect((await intercepted.fetch()).status()).toBe(201);
      await intercepted.fulfill({status:503,json:{error:{code:"DATABASE_UNAVAILABLE"}}});
    }, {times:1});
    await page.getByLabel("Driver name").fill("Earlier driver");
    await page.getByLabel("Driver zone").selectOption("east");
    await page.getByRole("button",{name:"Add driver"}).click();
    await expect(page.getByText("Outcome unknown. Retry the same operation.")).toBeVisible();
    const saved = await page.evaluate(key=>sessionStorage.getItem(key),slot);
    expect(JSON.parse(saved!).scope).toBe("legacy");

    const opened = page.context().waitForEvent("page");
    await page.getByRole("link",{name:"Open a separate tab to claim"}).click();
    const other = await opened;
    try {
      await other.getByRole("button",{name:"Claim trip",exact:true}).waitFor();
      other.once("dialog",dialog=>void dialog.accept());
      await other.getByRole("button",{name:"Claim trip",exact:true}).click();
      await expect(other.getByRole("button",{name:"Claim trip",exact:true})).toHaveCount(0);
    } finally { await other.close(); }
    await page.bringToFront();

    const requests: { scope: string; recovery: string; sameKey: boolean; body: unknown }[] = [];
    page.on("request", request => {
      if (!request.url().endsWith(route)) return;
      const headers = request.headers();
      requests.push({
        scope: headers["x-groupride-scope"] ?? (headers["x-groupride-organizer"] ? "organizer" : "missing"),
        recovery: headers["x-groupride-recovery"],
        sameKey: headers["idempotency-key"] === key,
        body: request.postDataJSON(),
      });
    });
    // The original tab still sees a legacy trip. Its rejected probe must fall back to the owner.
    const probes = ["legacy", "organizer"].map(scope => ({ scope, recovery: "probe", sameKey: true, body }));
    const reply = page.waitForResponse(response=>response.url().endsWith(route) && response.status()===(committed?201:409));
    await page.getByRole("button",{name:"Retry",exact:true}).click();
    const result = await reply;
    if (!committed) {
      expect((await result.json()).error.code).toBe("NO_RECEIPT");
      await expect(page.getByRole("button",{name:"Apply earlier change"})).toBeVisible();
      expect(await page.evaluate(key=>sessionStorage.getItem(key),slot)).toBe(saved);
      expect(requests).toEqual(probes);
      const before = await (await page.request.get(`/api/trips/${id}`,{headers:await organizerHeaders(page)})).json();
      expect(before.drivers).toHaveLength(0);
      page.once("dialog",dialog=>void dialog.accept());
      await page.getByRole("button",{name:"Apply earlier change"}).click();
    } else {
      expect(result.headers()["idempotency-replayed"]).toBe("true");
    }
    await expect(page.getByRole("button",{name:"Retry",exact:true})).toHaveCount(0);
    await expect(page.getByText(/Earlier driver \(east\)/)).toBeVisible();
    expect(await page.evaluate(key=>sessionStorage.getItem(key),slot)).toBeNull();
    expect(requests).toEqual(committed ? probes : [
      ...probes, { scope: "organizer", recovery: "adopt", sameKey: true, body },
    ]);
    const final = await (await page.request.get(`/api/trips/${id}`,{headers:await organizerHeaders(page)})).json();
    expect(final.drivers).toHaveLength(1);
  });
}

test("AUTH-21: a restored dashboard stays private until session verification completes", async ({ page }) => {
  await createTrip(page, "Restored private trip");
  const heading = page.getByRole("heading", { name: "Restored private trip" });
  await expect(heading).toBeVisible();
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/auth/session", async route => {
    await gate;
    await route.continue();
  });
  const checked = page.waitForRequest("**/api/auth/session");
  try {
    // Exercise persisted events even when Chromium disables the back/forward cache.
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
    await expect(heading).toBeHidden();
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    await checked;
    await expect(heading).toBeHidden();
    await expect(page.getByText("Checking organizer session…")).toBeVisible();
  } finally { release(); }
  await expect(heading).toBeVisible();
});

test("ISSUE-204: organizer retry blocks a substituted operation and recovers the original", async ({ page }) => {
  const id = await createTrip(page, "Organizer retry identity");
  const trip = `/api/trips/${id}`;
  const expiryRoute = trip + "/expiry";
  const pendingKey = "groupride.pending.v1";
  const headers = await organizerHeaders(page);
  const snapshot = async () => (await page.request.get(trip, { headers })).json();
  const before = await snapshot();
  await page.route("**" + expiryRoute, route =>
    route.fulfill({ status: 503, json: { error: { code: "DATABASE_UNAVAILABLE" } } }), { times: 1 });
  await page.getByRole("button", { name: "Extend by 24 hours" }).click();
  await expect(page.getByText("Outcome unknown. Retry the same operation.")).toBeVisible();
  const original = (await page.evaluate(key => sessionStorage.getItem(key), pendingKey))!;
  const envelope = JSON.parse(original);
  const writeSlot = (raw: string) => page.evaluate(({ key, raw }) => sessionStorage.setItem(key, raw), { key: pendingKey, raw });
  const substituted = JSON.stringify({
    ...envelope, operation: {
      ...envelope.operation, canonicalRoute: trip + "/drivers",
      normalizedBody: { name: "Unexpected driver", zoneId: "east", seatCapacity: 1 },
    },
  });

  const dispatched: string[] = [];
  page.on("request", request => {
    if (request.method() === "POST" && new URL(request.url()).pathname.startsWith(trip + "/")) {
      dispatched.push(new URL(request.url()).pathname);
    }
  });
  const retry = page.getByRole("button", { name: "Retry", exact: true });
  for (const replacement of [substituted, JSON.stringify(envelope.operation)]) {
    await writeSlot(replacement);
    await retry.click();
    await expect(page.getByText("The saved request is missing, unreadable or changed. Retry is blocked.")).toBeVisible();
    expect(await page.evaluate(key => sessionStorage.getItem(key), pendingKey)).toBe(replacement);
  }
  expect(dispatched).toEqual([]);
  expect(await snapshot()).toMatchObject({ expiresAt: before.expiresAt, drivers: [] });

  await writeSlot(original);
  const completed = page.waitForResponse(response => response.url().endsWith(expiryRoute) && response.ok());
  await retry.click();
  const response = await completed;
  expect(response.request().headers()["idempotency-key"]).toBe(envelope.operation.key);
  expect(response.request().postDataJSON()).toEqual(envelope.operation.normalizedBody);
  await expect(retry).toHaveCount(0);
  expect(await page.evaluate(key => sessionStorage.getItem(key), pendingKey)).toBeNull();
  expect(dispatched).toEqual([expiryRoute]);
  expect(await snapshot()).toMatchObject({
    expiresAt: new Date(Date.parse(before.expiresAt) + 86_400_000).toISOString(), drivers: [],
  });
});

test("home separates sign-in from organizer actions and recovers a lost deletion response", async ({ page, browser }) => {
  const guest = await browser.newPage({ storageState: { cookies: [], origins: [] } });
  try {
    await guest.goto("/");
    await guest.getByRole("button", { name: "Sign in to get started" }).waitFor();
    await expect(guest.getByRole("link", { name: /trip/i })).toHaveCount(0);
    await guest.getByRole("button", { name: "Sign in to get started" }).click();
    await expect(guest.getByLabel("Email address")).toBeVisible();
  } finally { await guest.close(); }

  const id = await createTrip(page, "Home deletion");
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "My Trips" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Create trip" })).toHaveCount(1);
  const button = page.getByRole("button", { name: "Delete Home deletion" });
  const keys: string[] = [];
  await page.route("**/api/trips/" + id, async route => {
    if (route.request().method() !== "DELETE") return route.continue();
    keys.push(route.request().headers()["idempotency-key"]);
    if (keys.length > 1) return route.continue();
    const response = await route.fetch();
    expect(response.status()).toBe(200);
    await route.fulfill({ status: 503, json: {} });
  });
  page.once("dialog", dialog => dialog.dismiss());
  await button.click();
  expect(keys).toEqual([]);
  page.once("dialog", dialog => dialog.accept());
  await button.click();
  await expect(page.getByText("Deletion could not be confirmed.")).toBeVisible();
  await page.reload();
  const retry = page.getByRole("button", { name: "Retry deletion" });
  await expect(retry).toBeEnabled();
  await expect(button).toHaveCount(0);
  const storageKey = "groupride.pending.v1";
  const original = await page.evaluate(key => sessionStorage.getItem(key)!, storageKey);
  const changed = JSON.parse(original);
  changed.operation.method = "POST";
  changed.operation.canonicalRoute += "/expiry";
  const replacement = JSON.stringify(changed);
  await page.evaluate(([key, value]) => sessionStorage.setItem(key, value), [storageKey, replacement]);
  page.once("dialog", dialog => dialog.accept());
  await retry.click();
  await expect(page.getByText(/Retry is blocked/)).toBeVisible();
  expect(keys).toHaveLength(1);
  expect(await page.evaluate(key => sessionStorage.getItem(key), storageKey)).toBe(replacement);
  await page.evaluate(([key, value]) => sessionStorage.setItem(key, value), [storageKey, original]);
  page.once("dialog", dialog => dialog.accept());
  await retry.click();
  await expect.poll(() => page.evaluate(key => sessionStorage.getItem(key), storageKey)).toBeNull();
  await expect(retry).toHaveCount(0);
  expect(keys).toEqual([keys[0], keys[0]]);

  await createTrip(page, "Confirmed deletion");
  await page.getByRole("link", { name: "GroupRide", exact: true }).click();
  const confirmed = page.getByRole("button", { name: "Delete Confirmed deletion" });
  page.once("dialog", dialog => dialog.accept());
  await confirmed.click();
  await expect(confirmed).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Loading trips…")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "My Trips" })).toBeVisible();
  await expect(confirmed).toHaveCount(0);
});

test("ISSUE-209: profile navigation restores only the current organizer's reviewed preview", async ({ page }) => {
  const tripId = await createTrip(page, "Preview return");
  await addDriver(page, "Dana", "north", 1);
  await addDriver(page, "Eli", "east", 1);
  await addPassenger(page, "Alex", "east");
  const preview = page.getByTestId("preview-ready");
  const save = page.getByRole("button", { name: "Save plan" });
  const openProfile = async () => {
    await page.getByRole("button", { name: "Organizer account" }).click();
    await page.getByRole("button", { name: "View profile" }).click();
    await expect(page.getByRole("heading", { name: "Organizer profile" })).toBeVisible();
  };
  const automatic = page.waitForResponse(r => r.url().endsWith("/match/preview") && r.ok());
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const original = await (await automatic).json();
  await expect(preview).toContainText("Optimal: 1 matched, cost 0");
  await openProfile();
  const restored = page.waitForResponse(r => r.url().includes("/match/preview?") && r.ok());
  await page.goBack();
  expect((await (await restored).json()).previewId).toBe(original.previewId);
  await expect(preview).toContainText("Optimal: 1 matched, cost 0");
  await preview.getByRole("button", { name: /^Alex/ }).click();
  await preview.getByRole("button", { name: "Move Alex to Dana" }).click();
  await expect(preview).toContainText("Edited plan: 1 matched, cost 7");
  await openProfile();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(preview).toContainText("Edited plan: 1 matched, cost 7");
  await expect(preview.getByRole("article", { name: "Dana" })).toContainText("Alex");
  await save.click();
  await expect(page.getByTestId("saved-plan-origin")).toHaveText("Manually edited");
  await page.getByRole("button", { name: "Edit saved plan" }).click();
  await expect(preview).toContainText("Saved arrangement: 1 matched, cost 7");
  await openProfile();
  const changed = await page.request.post("/api/trips/" + tripId + "/requests", {
    headers: { ...await organizerHeaders(page), "idempotency-key": crypto.randomUUID() },
    data: { name: "Late passenger", zoneId: "north" },
  });
  expect(changed.status()).toBe(201);
  await page.goBack();
  await expect(page.getByText(/previous preview is unavailable or out of date/)).toBeVisible();
  await expect(preview).toHaveCount(0);
  await expect(save).toBeDisabled();
  await expect(page.getByText(/Late passenger \(north\)/)).toBeVisible();
});

test("profile arrow and browser Back return to the same organizer page", async ({ page }) => {
  await page.goto("/my-trips");
  const openProfile = async () => {
    await page.getByRole("button", { name: "Organizer account" }).click();
    await page.getByRole("button", { name: "View profile" }).click();
    await expect(page.getByRole("heading", { name: "Organizer profile" })).toBeVisible();
  };
  const myTrips = page.getByRole("heading", { name: "My Trips" });
  await openProfile();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(myTrips).toBeVisible();
  await openProfile();
  await page.goBack();
  await expect(myTrips).toBeVisible();
  await page.goForward();
  await expect(page.getByRole("heading", { name: "Organizer profile" })).toBeVisible();
  await page.goBack();
  await expect(myTrips).toBeVisible();
  await openProfile();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page).toHaveURL("/my-trips");
  await expect(myTrips).toBeVisible();
});

test("a directly opened profile falls back to My Trips", async ({ page }) => {
  await page.goto("/sign-in?view=profile");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page).toHaveURL("/my-trips");
});

test("My Trips opens a creation dialog and provides header navigation on phone screens", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 720 });
  await page.goto("/my-trips");
  const header = page.getByRole("banner");
  const profile = header.getByRole("button", { name: "Organizer account" });
  const back = header.getByRole("button", { name: "Back", exact: true });
  await profile.click();
  const viewProfile = header.getByRole("button", { name: "View profile" });
  await expect(viewProfile).toBeVisible();
  await expect(header.getByRole("button", { name: "Sign out", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(viewProfile).toBeHidden();
  await expect(profile).toBeFocused();
  await profile.click();
  await viewProfile.click();
  await expect(page.getByRole("heading", { name: "Organizer profile" })).toBeVisible();
  await expect(page.getByText(/Signed in as/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out of this browser" })).toBeVisible();
  await back.click();
  const create = page.getByRole("button", { name: "Create trip", exact: true });
  await create.click();
  const dialog = page.getByRole("dialog", { name: "Create a trip" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("link")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Organizer account" })).toHaveCount(0);
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(create).toBeFocused();
  await create.click();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toHaveCount(0);
  await create.click();
  await dialog.getByLabel("Trip name").fill("Navigation check");
  await dialog.getByLabel("Destination").fill("Union");
  await fillDeparture(page, "2026-01-02", "09:30");
  await dialog.getByRole("button", { name: "Create trip" }).click();
  await expect(page.getByRole("heading", { name: "Navigation check" })).toBeVisible();
  await expect(profile).toBeVisible();
  await profile.click();
  await viewProfile.click();
  await expect(page.getByRole("heading", { name: "Organizer profile" })).toBeVisible();
  await back.click();
  await expect(page.getByRole("heading", { name: "Navigation check" })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL("/my-trips");
  await page.goForward();
  await expect(page.getByRole("heading", { name: "Navigation check" })).toBeVisible();
  await back.click();
  await page.getByRole("link", { name: "Manage Navigation check" }).click();
  await expect(page.getByRole("heading", { name: "Navigation check" })).toBeVisible();
  await back.click();
  await expect(page.getByRole("heading", { name: "My Trips" })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole("heading", { name: "Navigation check" })).toBeVisible();
  await page.goBack();
  await page.getByRole("link", { name: "Manage Navigation check" }).click();
  await expect(page.getByRole("heading", { name: "Navigation check" })).toBeVisible();
  await back.click();
  await expect(page).toHaveURL("/my-trips");
});

test.describe("isolated trip lists", () => {
  test.use({ storageState: async ({ browser }, provide) => provide(await freshOrganizer(browser)) });

  test("ISSUE-219: a restored invitation rechecks deletion before showing the form", async ({ page, browser }) => {
    await createTrip(page, "Restored invitation");
    const invite = await page.getByRole("link", { name: "Open invite" }).getAttribute("href");
    const guest = await browser.newPage({ storageState: { cookies: [], origins: [] } });
    try {
      await guest.goto(new URL(invite!, page.url()).href);
      const heading = guest.getByRole("heading", { name: "Restored invitation" });
      await expect(heading).toBeVisible();
      await page.goto("/my-trips");
      page.once("dialog", dialog => void dialog.accept());
      const remove = page.getByRole("button", { name: "Delete Restored invitation" });
      await remove.click();
      await expect(remove).toHaveCount(0);

      await guest.route("**/api/guest/invitation", route => route.fulfill({ status: 503 }), { times: 1 });
      await guest.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
      const retry = guest.getByRole("button", { name: "Retry invitation" });
      await expect(retry).toBeVisible();
      await expect(heading).toHaveCount(0);
      await retry.click();
      await expect(guest.getByRole("heading", { name: "Trip invitation unavailable" })).toBeVisible();
      await expect(guest.getByRole("button", { name: "Join as passenger" })).toHaveCount(0);
    } finally {
      await guest.close();
    }
  });

  test("ISSUE-220: retrying Load more reconciles moves across the cursor in both directions", async ({ page }) => {
    await page.goto("/my-trips");
    const headers = await organizerHeaders(page);
    const ids: string[] = [];
    for (let day = 1; day <= 26; day++) {
      const response = await page.request.post("/api/trips", {
        headers: { ...headers, "idempotency-key": crypto.randomUUID() },
        data: {
          name: "Bus " + day, destinationLabel: "Union",
          departAt: "2030-02-" + String(day).padStart(2, "0") + "T12:00Z",
        },
      });
      expect(response.status()).toBe(201);
      ids.push((await response.json()).id);
    }
    await page.reload();
    const rows = page.locator(".trip-row");
    await expect(rows).toHaveCount(25);
    const other = await page.context().newPage();
    for (const [index, date] of [[0, "2030-03-01"], [25, "2030-01-01"]] as const) {
      await other.goto("/trips/" + ids[index]);
      await other.getByRole("button", { name: "Edit trip details" }).click();
      await fillDeparture(other, date, "12:00");
      await other.getByRole("button", { name: "Save trip details" }).click();
      await expect(other.locator(".page-heading time")).toHaveAttribute("datetime", date + "T12:00:00.000Z");
    }
    await page.bringToFront();
    await page.route("**/api/trips?cursor=*", route => route.fulfill({ status: 503 }), { times: 1 });
    await page.getByRole("button", { name: "Load more trips" }).click();
    const retry = page.getByRole("button", { name: "Retry loading trips" });
    await expect(retry).toBeVisible();
    await expect(rows.first().locator("h3")).toHaveText("Bus 1");
    await retry.click();
    await expect(rows).toHaveCount(26);
    await expect(rows.first().locator("h3")).toHaveText("Bus 26");
    await expect(rows.last().locator("h3")).toHaveText("Bus 1");
    await expect(rows.last().locator("time").first()).toHaveAttribute("datetime", "2030-03-01T12:00:00.000Z");
    expect(new Set(await rows.locator("a").evaluateAll(links => links.map(link => link.getAttribute("href")))).size).toBe(26);
  });
});
