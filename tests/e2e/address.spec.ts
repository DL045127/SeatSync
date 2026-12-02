// L-03 browser workflow for address trips against a production build, the test
// database and the OFFLINE fixture provider: keyboard-only search and selection,
// ambiguous/empty results, editing clears a selection, superseded replies, and
// create -> register -> preview -> save -> reload. Expected numbers are derived
// by hand from data/fixture-places.json (see tests/concurrency/address-workflow).
//   Delta->Alpha 403 s + Alpha->Hall 346 s - Delta->Hall 519 s = 230 s = 3 min 50 s

import { createHash } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { assertLocalTarget, setupRole, testDatabase } from "../../src/db/local-target.ts";
import { createPool } from "../../src/db/pool.ts";
import { fillDeparture } from "./departure.ts";

const VENUE = "GROUPRIDE FIXTURE — Event Hall";

/** The suggestion options only: a <select>'s own <option> elements also have role "option". */
const suggestions = (page: Page) => page.getByRole("listbox").getByRole("option");

/** Collect any request that leaves loopback: the offline workflow must make none. */
function watchExternalRequests(page: Page): string[] {
  const external: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (!["127.0.0.1", "localhost"].includes(url.hostname) && url.protocol.startsWith("http")) external.push(request.url());
  });
  return external;
}

async function version(page: Page): Promise<number> {
  const value = await page.getByTestId("trip-status").getAttribute("data-version");
  return value === null ? -1 : Number(value);
}

/** Type into a combobox and choose the first selectable suggestion with the keyboard only. */
async function chooseByKeyboard(page: Page, name: string, text: string, expectedLabel: string): Promise<void> {
  const box = page.getByRole("combobox", { name });
  await box.click();
  await box.pressSequentially(text);
  await expect(suggestions(page).first()).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByText(`Selected: ${expectedLabel}`)).toBeVisible();
}

async function createAddressTrip(page: Page, name: string): Promise<string> {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Rotate recovery code", includeHidden: true })).toBeEnabled();
  await page.getByLabel("Trip type").selectOption("address");
  await page.getByLabel("Trip name").fill(name);
  await fillDeparture(page, "2027-03-05", "17:30", "America/Chicago");
  // Submission is blocked until an address is actually selected.
  await expect(page.getByRole("button", { name: "Create trip" })).toBeDisabled();
  await chooseByKeyboard(page, "Venue", "event hall", VENUE);
  await expect(page.getByRole("button", { name: "Create trip" })).toBeEnabled();
  await page.getByRole("button", { name: "Create trip" }).click();
  await page.waitForURL(/\/trips\/[0-9a-f-]+$/);
  return page.url().slice(page.url().lastIndexOf("/") + 1);
}

test.describe("phone layout", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("a venue can be selected by touch and the trip dashboard fits the viewport", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Rotate recovery code", includeHidden: true })).toBeEnabled();
    await page.getByLabel("Trip name").fill("Mobile event");
    await page.getByLabel("Trip type").selectOption("address");
    await page.getByRole("combobox", { name: "Venue" }).fill("event hall");
    await suggestions(page).first().tap();
    await expect(page.getByText(`Selected: ${VENUE}`)).toBeVisible();
    await fillDeparture(page, "2027-03-05", "17:30", "America/Chicago");
    const fitsViewport = () => page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth);
    expect(await fitsViewport()).toBe(true);
    await page.getByRole("button", { name: "Create trip" }).tap();
    await expect(page.getByRole("heading", { level: 1, name: "Mobile event" })).toBeVisible();
    await expect(page.getByTestId("driver-form")).toBeVisible();
    await expect(page.getByTestId("passenger-form")).toBeVisible();
    expect(await fitsViewport()).toBe(true);
  });
});

test("edit address participants with a confirmed replacement or retain the current address", async ({ page }) => {
  const external = watchExternalRequests(page);
  await createAddressTrip(page, "Edit address participants");
  await page.getByLabel("driver name").fill("Dana");
  await chooseByKeyboard(page, "Driver start address", "delta", "GROUPRIDE FIXTURE — Driver Start Delta");
  await page.getByRole("button", { name: "Add driver" }).click();
  await expect(page.getByRole("button", { name: "Edit driver Dana" })).toBeVisible();
  await page.getByLabel("passenger name").fill("Alex");
  await chooseByKeyboard(page, "Passenger pickup address", "pickup alpha", "GROUPRIDE FIXTURE — Pickup Alpha");
  await page.getByRole("button", { name: "Add passenger" }).click();
  await expect(page.getByRole("button", { name: "Edit passenger Alex" })).toBeVisible();

  const driver = page.getByRole("form", { name: "Edit driver details" });
  await page.getByRole("button", { name: "Edit driver Dana" }).click();
  await expect(driver.getByText(/Current address:/)).toBeVisible();
  await driver.getByLabel("Change address").check();
  const saveDriver = driver.getByRole("button", { name: "Save changes" });
  await expect(saveDriver).toBeDisabled();
  await chooseByKeyboard(page, "New driver start address", "echo", "GROUPRIDE FIXTURE — Driver Start Echo");
  await driver.getByLabel("Detour limit (minutes)").fill("7");
  await saveDriver.click();
  await expect(page.getByText(/Dana \(GROUPRIDE FIXTURE — Driver Start Echo\) seats 1 · limit 7 min/)).toBeVisible();

  const passenger = page.getByRole("form", { name: "Edit passenger details" });
  await page.getByRole("button", { name: "Edit passenger Alex" }).click();
  await passenger.getByLabel("Name").fill("Avery");
  await passenger.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText(/Avery \(GROUPRIDE FIXTURE — Pickup Alpha\)/)).toBeVisible();
  await page.getByRole("button", { name: "Edit passenger Avery" }).click();
  await passenger.getByLabel("Change address").check();
  await chooseByKeyboard(page, "New passenger pickup address", "pickup bravo", "GROUPRIDE FIXTURE — Pickup Bravo");
  await passenger.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText(/Avery \(GROUPRIDE FIXTURE — Pickup Bravo\)/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Dana \(GROUPRIDE FIXTURE — Driver Start Echo\) seats 1 · limit 7 min/)).toBeVisible();
  await expect(page.getByText(/Avery \(GROUPRIDE FIXTURE — Pickup Bravo\)/)).toBeVisible();
  expect(external).toEqual([]);
});

test("L-03: keyboard search, confirm, register, preview, save and reload, with fixture labelling and zero outbound requests", async ({ page, browser }) => {
  const external = watchExternalRequests(page);
  await createAddressTrip(page, "Austin evening event");
  await expect(page.getByTestId("trip-venue")).toContainText("GROUPRIDE FIXTURE — Event Hall");
  await expect(page.getByTestId("trip-venue")).toContainText("Fixture data: fictional places and driving times.");

  let before = await version(page);
  await page.getByLabel("driver name").fill("Dana");
  await chooseByKeyboard(page, "Driver start address", "delta", "GROUPRIDE FIXTURE — Driver Start Delta");
  await page.getByLabel("driver seats").fill("1");
  await expect(page.getByLabel("driver detour limit (minutes)")).toHaveValue("15"); // the proposed default
  await page.getByTestId("driver-form").getByRole("button", { name: "Add driver" }).click();
  await expect(page.getByTestId("trip-status")).toHaveAttribute("data-version", String(before + 1));
  await expect(page.getByText(/Dana \(GROUPRIDE FIXTURE — Driver Start Delta\) seats 1 · limit 15 min/)).toBeVisible();

  before = await version(page);
  await page.getByLabel("passenger name").fill("Pat");
  await chooseByKeyboard(page, "Passenger pickup address", "pickup alpha", "GROUPRIDE FIXTURE — Pickup Alpha");
  await page.getByTestId("passenger-form").getByRole("button", { name: "Add passenger" }).click();
  await expect(page.getByTestId("trip-status")).toHaveAttribute("data-version", String(before + 1));
  await expect(page.getByText(/Pending operation/)).toHaveCount(0);

  // Preview shows the named pairing, its unit and the fixture provenance BEFORE saving.
  const pickupCardText = /Pat.*GROUPRIDE FIXTURE — Pickup Alpha.*3 min 50 s estimated detour/;
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.getByTestId("preview-ready")).toBeVisible();
  await expect(page.getByTestId("preview-assignments").getByRole("article", { name: "Dana" }).getByTestId("pickup-stop"))
    .toHaveText(pickupCardText);
  await expect(page.getByTestId("preview-ready")).toContainText("sum of pickup-stop detours 3 min 50 s");
  await expect(page.getByTestId("preview-estimate")).toContainText("Fixture estimate: fictional driving times.");
  await expect(page.getByTestId("preview-estimate")).toContainText("3 fetched");

  await page.getByRole("button", { name: "Save plan" }).click();
  await expect(page.getByTestId("trip-status")).toContainText("Plan saved");
  await expect(page.getByTestId("trip-status")).toContainText("Matched: 1");
  await expect(page.getByTestId("trip-status")).toContainText("Sum of pickup-stop detours: 3 min 50 s");
  await expect(page.getByTestId("saved-assignments").getByRole("article", { name: "Dana" }).getByTestId("pickup-stop"))
    .toHaveText(pickupCardText);

  // Reload reproduces the reviewed assignment and its estimate.
  await page.reload();
  await expect(page.getByTestId("trip-status")).toContainText("Plan saved");
  await expect(page.getByTestId("saved-assignments").getByRole("article", { name: "Dana" }).getByTestId("pickup-stop"))
    .toHaveText(pickupCardText);
  await expect(page.getByTestId("trip-venue")).toContainText("Fixture data");
  await expect(page.getByTestId("saved-estimate")).toContainText("0 predicted base credits");
  const visitor = await browser.newPage();
  try {
    await visitor.goto(page.url());
    await expect(visitor.getByTestId("saved-estimate")).toContainText("GroupRide fixture data");
    await expect(visitor.getByTestId("saved-estimate")).not.toContainText(/Observed|fetched|credits/);
    await expect(visitor.getByTestId("saved-assignments")).toContainText("3 min 50 s estimated detour");
  } finally {
    await visitor.close();
  }
  await page.getByRole("button", { name: "Edit driver Dana" }).click();
  const edit = page.getByRole("form", { name: "Edit driver details" });
  await edit.getByLabel("Detour limit (minutes)").fill("14");
  await edit.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText(/Dana.*limit 14 min/)).toBeVisible();
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(page.getByTestId("preview-estimate")).toContainText("3 from this trip, 0 fetched");
  await page.getByRole("button", { name: "Save plan" }).click();
  await expect(page.getByTestId("trip-status")).toContainText("Matched: 1");
  expect(external).toEqual([]); // the whole workflow stayed on loopback
});

test("a production preview and saved reload show one charge for two riders at the same pickup", async ({ page }) => {
  const external = watchExternalRequests(page);
  await createAddressTrip(page, "Shared pickup");
  await page.getByLabel("driver name").fill("Dana");
  await page.getByLabel("driver seats").fill("2");
  await chooseByKeyboard(page, "Driver start address", "driver start delta", "GROUPRIDE FIXTURE — Driver Start Delta");
  await page.getByRole("button", { name: "Add driver" }).click();
  await expect(page.getByRole("button", { name: "Edit driver Dana" })).toBeVisible();
  await page.getByLabel("driver name").fill("Eli");
  await page.getByLabel("driver seats").fill("1");
  await chooseByKeyboard(page, "Driver start address", "driver start echo", "GROUPRIDE FIXTURE — Driver Start Echo");
  await page.getByRole("button", { name: "Add driver" }).click();
  await expect(page.getByRole("button", { name: "Edit driver Eli" })).toBeVisible();
  for (const name of ["Alex", "Casey"]) {
    await page.getByLabel("passenger name").fill(name);
    await chooseByKeyboard(page, "Passenger pickup address", "pickup alpha", "GROUPRIDE FIXTURE — Pickup Alpha");
    await page.getByRole("button", { name: "Add passenger" }).click();
    await expect(page.getByRole("button", { name: `Edit passenger ${name}` })).toBeVisible();
  }
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const ready = page.getByTestId("preview-ready");
  await expect(ready).toContainText("Optimal: 2 matched, sum of pickup-stop detours 3 min 50 s");
  const previewStop = ready.getByTestId("pickup-stop");
  await expect(previewStop).toHaveCount(1);
  await expect(previewStop.getByRole("list", { name: "Passengers" }).getByRole("listitem")).toHaveCount(2);
  await expect(previewStop).toContainText("3 min 50 s estimated detour");
  await page.getByRole("button", { name: "Save plan" }).click();
  const status = page.getByTestId("trip-status");
  await expect(status).toContainText("Plan saved");
  await page.reload();
  const saved = page.getByTestId("saved-assignments");
  await expect(status).toContainText("Sum of pickup-stop detours: 3 min 50 s");
  await expect(saved).toContainText("2 of 2 seats filled");
  const savedStop = saved.getByTestId("pickup-stop");
  await expect(savedStop).toHaveCount(1);
  await expect(savedStop).toContainText("Alex");
  await expect(savedStop).toContainText("Casey");

  // Delta's detour is 230 s and Echo's is 18 s. Two cars cost 248 s
  // when Delta loses a seat, and a single remaining rider can take Echo.
  const previewAgain = async () => {
    const response = page.waitForResponse(res => res.url().endsWith("/match/preview") && res.ok());
    await page.getByRole("button", { name: "Preview", exact: true }).click();
    const result = await (await response).json();
    expect(result.estimate).toMatchObject({ origins: { fetched: 0, store: 0 }, requests: [], predictedBaseCredits: 0 });
  };
  await page.getByRole("button", { name: "Edit driver Dana" }).click();
  const editDriver = page.getByRole("form", { name: "Edit driver details" });
  await editDriver.getByLabel("Seats available").fill("1");
  await editDriver.getByRole("button", { name: "Save changes" }).click();
  await expect(status).toContainText("Needs a new plan");
  await expect(saved).toHaveCount(0);
  await previewAgain();
  await expect(ready).toContainText("Optimal: 2 matched, sum of pickup-stop detours 4 min 8 s");
  await expect(ready.getByTestId("pickup-stop")).toHaveCount(2);
  await page.getByRole("button", { name: "Save plan" }).click();
  await expect(status).toContainText("Plan saved");
  await page.reload();
  await expect(status).toContainText("Sum of pickup-stop detours: 4 min 8 s");
  for (const [name, detour] of [["Dana", "3 min 50 s"], ["Eli", "0 min 18 s"]]) {
    const card = saved.getByRole("article", { name });
    await expect(card).toContainText("1 of 1 seats filled");
    await expect(card.getByTestId("pickup-stop")).toHaveText(new RegExp(detour));
  }

  const alex = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: "Edit passenger Alex" }) });
  await alex.getByRole("button", { name: "Withdraw", exact: true }).click();
  await expect(status).toContainText("Needs a new plan");
  await expect(saved).toHaveCount(0);
  await previewAgain();
  await expect(ready).toContainText("Optimal: 1 matched, sum of pickup-stop detours 0 min 18 s");
  await expect(ready.getByTestId("pickup-stop")).toHaveCount(1);
  await expect(ready.getByTestId("pickup-stop")).toContainText("Casey");
  await page.getByRole("button", { name: "Save plan" }).click();
  await expect(status).toContainText("Plan saved");
  await page.reload();
  await expect(status).toContainText("Sum of pickup-stop detours: 0 min 18 s");
  await expect(saved.getByRole("article", { name: "Eli" })).toContainText("1 of 1 seats filled");
  await expect(savedStop).toHaveCount(1);
  await expect(savedStop).toContainText("Casey");
  const savedEli = saved.getByRole("article", { name: "Eli" });
  const savedDana = saved.getByRole("article", { name: "Dana" });
  await expect(saved.locator('[draggable="true"]')).toHaveCount(0);
  await previewAgain();
  await ready.getByRole("article", { name: "Eli" }).getByRole("button", { name: "Casey" })
    .dragTo(ready.getByRole("article", { name: "Dana" }));
  await expect(ready).toContainText("Edited plan: 1 matched, sum of pickup-stop detours 3 min 50 s");
  await expect(ready.getByRole("article", { name: "Dana" }).getByTestId("pickup-stop")).toContainText("Casey");
  await expect(savedEli).toContainText("Casey");
  await page.getByRole("button", { name: "Save plan" }).click();
  await expect(savedDana.getByTestId("pickup-stop")).toContainText("Casey");
  expect(external).toEqual([]);
});

test("L-03: ambiguous results are shown but cannot be chosen, and empty results say so", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Trip type").selectOption("address");
  const box = page.getByRole("combobox", { name: "Venue" });
  await box.click();
  await box.pressSequentially("alpha");
  const options = suggestions(page);
  await expect(options).toHaveCount(3);
  const street = options.filter({ hasText: "street only" });
  await expect(street).toHaveAttribute("aria-disabled", "true");
  await expect(street).toContainText("be more specific");
  // Clicking an unusable result selects nothing.
  await street.click({ force: true }); // Playwright refuses to click aria-disabled elements unless forced
  await expect(page.getByText(/Selected:/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Create trip" })).toBeDisabled();
  // Arrow keys skip unusable options: the first Enter chooses the first USABLE one.
  await page.keyboard.press("Enter");
  await expect(page.getByText("Selected: GROUPRIDE FIXTURE — Pickup Alpha")).toBeVisible();

  await box.fill("zzzz nothing here");
  await expect(page.getByText("No matching address.")).toBeVisible();
  await expect(page.getByText(/Selected:/)).toHaveCount(0);
});

test("ISSUE-084: the picker asks which building, clears the old choice and accepts a clarified street", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Trip type").selectOption("address");
  await page.getByLabel("Trip name").fill("Clarify the venue");
  await fillDeparture(page, "2027-03-05", "17:30", "America/Chicago");
  await chooseByKeyboard(page, "Venue", "event hall", VENUE);
  const box = page.getByRole("combobox", { name: "Venue" });
  const create = page.getByRole("button", { name: "Create trip" });
  const clarification = page.getByTestId("picker-venue").getByRole("alert");
  for (const [ambiguous, corrected] of [
    ["100 Fixture Plaza, 11 Alpha Court", "100 Fixture Plaza"],
    ["100 Fixture Plaza - 11 Alpha Court", '"Event Hall"'],
    ["100 Fixture Plaza, Austin, TX - 11 Alpha Court, Dallas, TX", '"Event Hall", Fixtureville, TX'],
    ["100 Fixture Plaza, Austin, TX, or 11 Alpha Court, Dallas, TX", "100 Fixture Plaza"],
  ]) {
    await expect(create).toBeEnabled();
    await box.fill(ambiguous);
    await expect(clarification).toContainText("Enter one building number and street name.");
    await expect(suggestions(page)).toHaveCount(0);
    await box.press("Enter");
    await expect(create).toBeDisabled();
    await box.fill("");
    await chooseByKeyboard(page, "Venue", corrected, VENUE);
    await expect(clarification).toHaveCount(0);
    await expect(create).toBeEnabled();
  }
  await box.fill('"Event Hall", Austin, TX, USA');
  await expect(page.getByText("No matching address.")).toBeVisible();
  await expect(suggestions(page)).toHaveCount(0);
  await expect(create).toBeDisabled();
});

test("L-03: editing the text clears the selection, so the form cannot submit a stale address", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Trip type").selectOption("address");
  await page.getByLabel("Trip name").fill("Edit Clears");
  await fillDeparture(page, "2027-03-05", "17:30", "America/Chicago");
  await chooseByKeyboard(page, "Venue", "event hall", VENUE);
  await expect(page.getByRole("button", { name: "Create trip" })).toBeEnabled();
  await page.getByRole("combobox", { name: "Venue" }).pressSequentially("x");
  await expect(page.getByText(/Selected:/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Create trip" })).toBeDisabled();
});

test("L-03: a superseded search reply can neither replace newer results nor override a choice", async ({ page }) => {
  // The FIRST query ("pickup") is answered slowly; later queries are answered at once.
  await page.route("**/api/locations/search", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}") as { query?: string };
    if (body.query === "pickup") await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await page.goto("/");
  await page.getByLabel("Trip type").selectOption("address");
  const box = page.getByRole("combobox", { name: "Venue" });
  await box.click();
  await box.fill("pickup"); // slow: five results, once it arrives
  await page.waitForTimeout(450); // past the debounce, so the slow request is in flight
  await box.fill("event hall"); // fast: one result
  await expect(suggestions(page)).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(page.getByText(`Selected: ${VENUE}`)).toBeVisible();
  // Now let the superseded slow reply arrive.
  await page.waitForTimeout(1800);
  await expect(page.getByText(`Selected: ${VENUE}`)).toBeVisible();
  await expect(page.getByRole("listbox")).toBeHidden();
  await expect(suggestions(page)).toHaveCount(0);
});

test("ISSUE-055: editing the query invalidates the visible options at once, so Enter cannot choose a stale one", async ({ page }) => {
  // The reply for "bravo" is held back so the pending window is long and observable.
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/locations/search", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}") as { query?: string };
    if (body.query === "bravo") await held;
    await route.continue();
  });
  await page.goto("/");
  await page.getByLabel("Trip type").selectOption("address");
  const box = page.getByRole("combobox", { name: "Venue" });
  await box.click();
  await box.fill("event hall");
  await expect(suggestions(page)).toHaveCount(1); // Event Hall is on screen
  await box.fill("bravo"); // edit the query: the old option must vanish immediately
  await expect(suggestions(page)).toHaveCount(0);
  await expect(box).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("Enter"); // while the new search is pending
  await page.waitForTimeout(400);
  await expect(page.getByText(/Selected:/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Create trip" })).toBeDisabled();
  // Once the reply arrives, Enter chooses the NEW query's result, never the old one.
  release();
  await expect(suggestions(page)).toHaveCount(1);
  await expect(suggestions(page).first()).toContainText("Pickup Bravo");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Selected: GROUPRIDE FIXTURE — Pickup Bravo")).toBeVisible();
});

test("ISSUE-055: a pointer cannot choose an option from a superseded query either", async ({ page }) => {
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/locations/search", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}") as { query?: string };
    if (body.query === "bravo") await held;
    await route.continue();
  });
  await page.goto("/");
  await page.getByLabel("Trip type").selectOption("address");
  const box = page.getByRole("combobox", { name: "Venue" });
  await box.click();
  await box.fill("event hall");
  const stale = suggestions(page).first();
  await expect(stale).toContainText("Event Hall");
  const staleBox = await stale.boundingBox();
  await box.fill("bravo");
  await expect(suggestions(page)).toHaveCount(0);
  // Click where the old option used to be.
  if (staleBox) await page.mouse.click(staleBox.x + 5, staleBox.y + 5);
  await expect(page.getByText(/Selected:/)).toHaveCount(0);
  release();
});

test("ISSUE-056: switching Addresses -> Zones -> Addresses leaves no hidden venue to submit", async ({ page }) => {
  const posts: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/api/trips") posts.push(request.url());
  });
  await page.goto("/");
  await page.getByLabel("Trip type").selectOption("address");
  await page.getByLabel("Trip name").fill("Hidden Venue");
  await fillDeparture(page, "2027-03-05", "17:30", "America/Chicago");
  await chooseByKeyboard(page, "Venue", "event hall", VENUE);
  await expect(page.getByRole("button", { name: "Create trip" })).toBeEnabled();

  await page.getByLabel("Trip type").selectOption("zone");
  await expect(page.getByLabel("Destination")).toBeVisible();
  await page.getByLabel("Trip type").selectOption("address");

  // The field is blank AND nothing is secretly selected.
  await expect(page.getByRole("combobox", { name: "Venue" })).toHaveValue("");
  await expect(page.getByText(/Selected:/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Create trip" })).toBeDisabled();
  // Implicit submission (Enter in another field) must not send a venue either.
  await page.getByLabel("Trip name").press("Enter");
  await page.waitForTimeout(500);
  expect(posts).toEqual([]);
  expect(new URL(page.url()).pathname).toBe("/");

  // Choosing a venue again works normally and creates the trip.
  await chooseByKeyboard(page, "Venue", "event hall", VENUE);
  await page.getByRole("button", { name: "Create trip" }).click();
  await page.waitForURL(/\/trips\/[0-9a-f-]+$/);
  await expect(page.getByTestId("trip-venue")).toContainText("GROUPRIDE FIXTURE — Event Hall");
  expect(posts).toHaveLength(1);
});

test("ISSUE-056: a zone trip is still created normally after visiting address mode", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Trip type").selectOption("address");
  await chooseByKeyboard(page, "Venue", "event hall", VENUE);
  await page.getByLabel("Trip type").selectOption("zone");
  await page.getByLabel("Trip name").fill("Zone After Address");
  await page.getByLabel("Destination").fill("Student Union");
  await fillDeparture(page, "2026-03-01", "09:30");
  await page.getByRole("button", { name: "Create trip" }).click();
  await page.waitForURL(/\/trips\/[0-9a-f-]+$/);
  await expect(page.getByTestId("trip-venue")).toHaveCount(0); // a zone trip: no venue
});

test("L-17: delayed, failed and superseded estimates leave Save with the current generation", async ({ page }) => {
  await createAddressTrip(page, "Waiting organizer");
  const preview = page.getByRole("button", { name: "Preview", exact: true });
  const save = page.getByRole("button", { name: "Save plan" });
  await preview.click();
  await expect(save).toBeEnabled();

  // Control the browser's delivery of an already-completed server reply, even
  // after an abort. Real routes and the saved server preview still supply the data.
  await page.evaluate(() => {
    const send = window.fetch.bind(window);
    const pending: Array<(failure: boolean) => void> = [];
    Object.assign(window, { deliverPreview: (failure: boolean) => pending.shift()!(failure) });
    window.fetch = async (url, init) => {
      if (!String(url).endsWith("/match/preview")) return send(url, init);
      const response = await send(url, { ...init, signal: undefined });
      return new Promise<Response>((resolve) => {
        pending.push((fail) => resolve(fail ? Response.json({ error: {} }, { status: 503 }) : response));
        document.documentElement.dataset.waiting = String(pending.length);
      });
    };
  });
  const deliver = async (failure: boolean, left: number) => {
    await page.evaluate(([fail, n]) => {
      (window as unknown as { deliverPreview: (x: boolean) => void }).deliverPreview(fail);
      document.documentElement.dataset.waiting = String(n);
    }, [failure, left] as const);
  };
  await preview.click();
  await expect(page.getByText("Estimating pickup times…")).toBeVisible();
  await expect(preview).toBeDisabled();
  await expect(save).toBeDisabled();
  await expect(page.locator("html")).toHaveAttribute("data-waiting", "1");
  await deliver(true, 0);
  const retry = page.getByRole("button", { name: "Retry preview" });
  await expect(retry).toBeEnabled();
  await expect(save).toBeDisabled();

  for (const failure of [false, true]) {
    await page.getByRole("button", { name: /^(Retry preview|Preview)$/ }).click();
    await expect(page.locator("html")).toHaveAttribute("data-waiting", "1");
    const before = await version(page);
    await page.getByLabel("passenger name").fill(failure ? "Pat" : "Lee");
    await chooseByKeyboard(page, "Passenger pickup address", "pickup alpha", "GROUPRIDE FIXTURE — Pickup Alpha");
    await page.getByTestId("passenger-form").getByRole("button", { name: "Add passenger" }).click();
    await expect(page.getByTestId("trip-status")).toHaveAttribute("data-version", String(before + 1));
    await preview.click();
    await expect(page.locator("html")).toHaveAttribute("data-waiting", "2");
    await deliver(failure, 1);
    await expect(page.getByText("Estimating pickup times…")).toBeVisible();
    await expect(preview).toBeDisabled();
    await expect(save).toBeDisabled();
    await deliver(false, 0);
    await expect(save).toBeEnabled();
    await expect(page.getByTestId("preview-ready")).toHaveAttribute("data-version", String(before + 1));
  }
});

test("L-17: browser deadline aborts a stalled response and Retry recovers the saved winner", async ({ page }) => {
  await createAddressTrip(page, "Deadline recovery");
  let first = true;
  let winner = "";
  await page.route("**/match/preview", async (route) => {
    if (!first) { await route.continue(); return; }
    first = false;
    const response = await route.fetch();
    winner = (await response.json()).previewId;
    // The server published, but delivery to the browser is deliberately stalled.
  });
  const save = page.getByRole("button", { name: "Save plan" });
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(page.getByText("Estimating pickup times…")).toBeVisible();
  const retry = page.getByRole("button", { name: "Retry preview" });
  await expect(retry).toBeEnabled({ timeout: 15_000 });
  await expect(save).toBeDisabled();
  expect(winner).not.toBe("");
  const retryResponse = page.waitForResponse((r) => r.url().endsWith("/match/preview"));
  await retry.click();
  expect(await (await retryResponse).json()).toMatchObject({ previewId: winner });
  await expect(save).toBeEnabled();
});

test("L-18: live-format fixture credits remain visible on suggestions, previews and saved estimates", async ({ page }) => {
  const external = watchExternalRequests(page);
  const source = "Fictional municipal address dataset";
  // Preserve fixture tokens and database writes. Only the provider metadata
  // presented to the browser is substituted in these recorded response shapes.
  await page.route("**/api/locations/search", async route => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...await response.json(), provider: "geoapify", attribution: source } });
  });
  await page.route(/\/api\/trips\/[\da-f-]+$/, async route => {
    const response = await route.fetch();
    const trip = await response.json();
    trip.venue = { ...trip.venue, provider: "geoapify", attribution: source };
    for (const driver of trip.drivers) {
      if (driver.location) driver.location = { ...driver.location, attribution: "© OpenStreetMap contributors" };
    }
    if (trip.estimate) trip.estimate.provider = "geoapify";
    await route.fulfill({ response, json: trip });
  });
  await page.route("**/match/preview", async route => {
    const response = await route.fetch();
    const preview = await response.json();
    preview.estimate.provider = "geoapify";
    await route.fulfill({ response, json: preview });
  });
  const credits = async (id: string) => {
    const section = page.getByTestId(id);
    for (const [name, href] of [
      ["Geoapify", "https://www.geoapify.com/"],
      ["© OpenStreetMap contributors", "https://www.openstreetmap.org/copyright"],
    ]) {
      const link = section.getByRole("link", { name, exact: true });
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute("href", href);
    }
    await expect(section).toContainText(source);
    expect((await section.innerText()).split("© OpenStreetMap contributors")).toHaveLength(2);
  };
  await page.goto("/");
  await page.getByLabel("Trip type").selectOption("address");
  const notice = page.getByText(/Geoapify receives your search text/);
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("Geoapify receives the selected driver start, passenger pickup, and venue coordinates");
  await page.getByLabel("Trip name").fill("Credit display");
  await fillDeparture(page, "2027-03-05", "17:30", "America/Chicago");
  await page.getByRole("combobox", { name: "Venue" }).fill("event hall");
  await credits("provider-attribution");
  await suggestions(page).first().click();
  await page.getByRole("button", { name: "Create trip" }).click();
  await page.getByLabel("driver name").fill("Fixture driver");
  await chooseByKeyboard(page, "Driver start address", "driver start delta", "GROUPRIDE FIXTURE — Driver Start Delta");
  await page.getByRole("button", { name: "Add driver" }).click();
  await expect(page.getByRole("button", { name: "Edit driver Fixture driver" })).toBeVisible();
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await credits("preview-estimate");
  await page.getByRole("button", { name: "Save plan" }).click();
  await credits("saved-estimate");
  await page.reload();
  await credits("saved-estimate");
  expect(external).toEqual([]);
});

test("ISSUE-152: Save of a superseded preview asks for a fresh preview at the same trip version", async ({ page }) => {
  const setupUrl = process.env.TEST_SETUP_DATABASE_URL!;
  assertLocalTarget(setupUrl, testDatabase, setupRole);
  const admin = createPool(setupUrl, 1);
  const external = watchExternalRequests(page);
  try {
    const tripId = await createAddressTrip(page, "Superseded preview");
    const status = page.getByTestId("trip-status");
    const preview = page.getByRole("button", { name: "Preview", exact: true });
    const save = page.getByRole("button", { name: "Save plan" });
    await expect(status).toHaveAttribute("data-version", "0");
    const published = page.waitForResponse(r => r.url().endsWith("/match/preview") && r.ok());
    await preview.click();
    const previous = await (await published).json();
    await expect(save).toBeEnabled();
    expect(previous.algorithmVersion).toMatch(/\+shared-stop-1$/);
    expect((await admin.query(
      "UPDATE match_previews SET algorithm_version=$3, optimal_result=optimal_result - 'pricing' - 'charges', greedy_result=greedy_result - 'pricing' - 'charges' WHERE id=$1 AND trip_id=$2",
      [previous.previewId, tripId, previous.algorithmVersion.replace(/\+shared-stop-1$/, "")],
    )).rowCount).toBe(1);

    const rejected = page.waitForResponse(r => r.url().endsWith("/match/commit"));
    await save.click();
    const conflict = await rejected;
    expect(conflict.status()).toBe(409);
    expect(await conflict.json()).toMatchObject({
      error: { code: "ALGORITHM_CHANGED" },
      operation: { outcome: "not_applied", key: conflict.request().headers()["idempotency-key"] },
    });
    const guidance = page.getByText(/Click Preview to create a fresh preview/);
    await expect(guidance).toBeVisible();
    await expect(page.getByText(/The trip changed/)).toHaveCount(0);
    await expect(status).toHaveAttribute("data-version", "0");
    await expect(page.getByTestId("preview-ready")).toHaveCount(0);
    await expect(save).toBeDisabled();
    await expect(preview).toBeEnabled();

    const republished = page.waitForResponse(r => r.url().endsWith("/match/preview") && r.ok());
    await preview.click();
    const fresh = await (await republished).json();
    expect(fresh.baseVersion).toBe(previous.baseVersion);
    expect(fresh.previewId).not.toBe(previous.previewId);
    await expect(guidance).toHaveCount(0);
    await expect(save).toBeEnabled();
    const saved = page.waitForResponse(r => r.url().endsWith("/match/commit"));
    await save.click();
    const success = await saved;
    expect(success.status()).toBe(200);
    expect(success.request().headers()["idempotency-key"]).not.toBe(conflict.request().headers()["idempotency-key"]);
    await expect(status).toContainText("Plan saved");
    await expect(status).toHaveAttribute("data-version", "1");
    expect(external).toEqual([]);
  } finally {
    await admin.end();
  }
});

test("ISSUE-133: an open trip drops estimate details on session loss and ignores a delayed owner preview", async ({ page }) => {
  await createAddressTrip(page, "Session visibility");
  const button = page.getByRole("button", { name: "Preview", exact: true });
  const estimate = page.getByTestId("preview-estimate");
  const context = page.context();
  const workspace = (await context.cookies()).find(cookie => cookie.name === "groupride_workspace")!;
  await button.click();
  await expect(estimate).toContainText("predicted base credits");
  const currentVersion = await version(page);

  const loseSession = async () => {
    const redacted = page.waitForResponse(async response => response.url() === page.url().replace("/trips/", "/api/trips/")
      && response.request().method() === "GET" && response.ok()
      && (await response.json()).canViewEstimate === false);
    await context.clearCookies({ name: workspace.name });
    await redacted;
  };
  await loseSession();
  await expect(estimate).not.toContainText(/predicted base credits|Observed|fetched/);
  await expect(estimate).toContainText("fictional driving times");
  await expect(page.getByTestId("trip-status")).toHaveAttribute("data-version", String(currentVersion));

  const restored = page.waitForResponse(async response => response.url() === page.url().replace("/trips/", "/api/trips/")
    && response.request().method() === "GET" && response.ok()
    && (await response.json()).canViewEstimate === true);
  await context.addCookies([workspace]);
  await restored;

  let deliver!: () => void;
  const held = new Promise<void>(resolve => { deliver = resolve; });
  let ready!: () => void;
  const fetched = new Promise<void>(resolve => { ready = resolve; });
  let finish!: () => void;
  const finished = new Promise<void>(resolve => { finish = resolve; });
  await page.route("**/match/preview", async route => {
    try {
      const response = await route.fetch();
      expect(await response.json()).toMatchObject({ estimate: { predictedBaseCredits: 0 } });
      ready();
      await held;
      await route.fulfill({ response }).catch(() => {}); // generation change can abort the browser request
    } finally {
      finish();
    }
  });
  try {
    await button.click();
    await fetched;
    await loseSession();
    await expect(button).toBeEnabled();
  } finally {
    deliver();
    await finished;
  }
  await expect(estimate).toHaveCount(0);
});

test("SC-11: choose an attached venue before trip creation without another search, override, then delete it", async ({ page }) => {
  const first = await createAddressTrip(page, "First saved venue");
  const { workspaceId } = await (await page.request.get("/api/workspace")).json();
  const venuePlaces = `/api/workspace/places?purpose=venue&expectedWorkspaceId=${workspaceId}`;
  await page.getByLabel("passenger name").fill("First saved rider");
  await chooseByKeyboard(page, "Passenger pickup address", "pickup alpha", "GROUPRIDE FIXTURE — Pickup Alpha");
  await page.getByTestId("passenger-form").getByRole("button", { name: "Add passenger" }).click();
  await expect.poll(async () => {
    const response = await page.request.get(`/api/workspace/places?purpose=pickup&tripId=${first}`);
    return (await response.json()).places.length;
  }).toBe(1);
  await expect.poll(async () => {
    const response = await page.request.get(venuePlaces);
    return (await response.json()).places.length;
  }).toBe(1);
  await page.goto("/");
  await page.getByLabel("Trip type").selectOption("address");
  const searches: string[] = [];
  page.on("request", request => {
    if (request.url().endsWith("/api/locations/search")) searches.push(request.postData() ?? "");
  });
  const input = page.getByRole("combobox", { name: "Venue" });
  await input.fill("100 Fixture Plaza Apt 4B Fixtureville TX");
  await expect(suggestions(page).first()).toContainText(VENUE);
  expect(searches).toEqual([]);
  await expect(page.getByRole("button", { name: "Create trip" })).toBeDisabled();
  await input.press("Enter");
  await expect(page.getByText(`Selected: ${VENUE}`)).toBeVisible();
  await page.getByLabel("Trip name").fill("Second saved venue");
  await fillDeparture(page, "2027-03-05", "17:30", "America/Chicago");
  await page.getByRole("button", { name: "Create trip" }).click();
  await expect(page.getByTestId("trip-venue")).toContainText(VENUE);
  const pickup = page.getByRole("combobox", { name: "Passenger pickup address" });
  await page.getByLabel("passenger name").fill("Second saved rider");
  await pickup.fill("11 Alpha Court");
  await expect(suggestions(page).first()).toContainText("GROUPRIDE FIXTURE — Pickup Alpha");
  await pickup.press("Enter");
  await expect(page.getByText("Selected: GROUPRIDE FIXTURE — Pickup Alpha")).toBeVisible();
  await page.getByTestId("passenger-form").getByRole("button", { name: "Add passenger" }).click();
  await expect(page.getByText(/Second saved rider \(GROUPRIDE FIXTURE/)).toBeVisible();
  expect(searches).toEqual([]);

  await page.goto("/");
  await page.getByLabel("Trip type").selectOption("address");
  await input.fill("100 Fixture Plaza");
  await expect(suggestions(page).first()).toContainText(VENUE);
  await page.getByRole("button", { name: "Search all addresses" }).click();
  await expect.poll(() => searches.length).toBe(1);
  await page.getByRole("button", { name: `Delete saved place ${VENUE}` }).click();
  await expect.poll(async () => {
    const response = await page.request.get(venuePlaces);
    return (await response.json()).places.length;
  }).toBe(0);
});

test("ISSUE-138: a venue draft fences another tab's recovered workspace until confirmation", async ({ browser, context, page }) => {
  const target = await browser.newContext();
  try {
    const targetPage = await target.newPage();
    await createAddressTrip(targetPage, "Target workspace venue");
    const { workspaceId } = await (await target.request.get("/api/workspace")).json();
    const list = `/api/workspace/places?purpose=venue&expectedWorkspaceId=${workspaceId}`;
    await expect.poll(async () => (await (await target.request.get(list)).json()).places.length).toBe(1);
    const rotation = await target.request.post("/api/workspace", {
      data: { action: "rotate", expectedWorkspaceId: workspaceId, expectedRecoveryVersion: 0 },
    });
    expect(rotation.ok()).toBe(true);
    const { recoveryCode } = await rotation.json();

    await page.addInitScript(() => Object.defineProperty(window, "BroadcastChannel", { value: undefined }));
    const bootstrapped = page.waitForResponse(response => response.url().endsWith("/api/workspace")
      && response.request().method() === "POST" && response.ok());
    await page.goto("/");
    await bootstrapped;
    await page.getByLabel("Trip type").selectOption("address");
    await page.getByLabel("Trip name").fill("Draft in the first workspace");
    const draft = await (await page.request.get("/api/workspace")).json();
    expect(draft.workspaceId).not.toBe(workspaceId);

    const secondTab = await context.newPage();
    const recovered = await secondTab.request.post("/api/workspace", { data: { action: "recover", code: recoveryCode } });
    expect(await recovered.json()).toEqual({ workspaceId });

    const staleList = page.waitForResponse(response => response.url().includes("/api/workspace/places?")
      && response.status() === 409);
    const input = page.getByRole("combobox", { name: "Venue" });
    await input.fill("100 Fixture Plaza");
    expect(new URL((await staleList).url()).searchParams.get("expectedWorkspaceId")).toBe(draft.workspaceId);
    const confirmation = page.getByRole("button", { name: "Use current workspace" });
    await expect(confirmation).toBeVisible();
    await expect(page.getByRole("button", { name: /Delete saved place/ })).toHaveCount(0);
    await expect(suggestions(page)).toHaveCount(0);
    expect((await (await target.request.get(list)).json()).places).toHaveLength(1);
    await confirmation.click();
    await expect(page.getByLabel("Trip name")).toHaveValue("Draft in the first workspace");
    await input.fill("100 Fixture Plaza");
    await expect(suggestions(page).first()).toContainText(VENUE);
  } finally {
    await target.close();
  }
});

test("SC-12: guest opt-in survives a lost receipt, skips autocomplete on another invite, and retries offline Forget", async ({ page, browser }) => {
  await createAddressTrip(page, "First guest pass trip");
  const first = new URL((await page.getByRole("link", { name: "Open invite" }).getAttribute("href"))!, page.url());
  await createAddressTrip(page, "Second guest pass trip");
  const second = new URL((await page.getByRole("link", { name: "Open invite" }).getAttribute("href"))!, page.url());
  const guest = await browser.newPage();
  const external = watchExternalRequests(guest);
  const passKey = "groupride.guest-place.v1";
  const stored = () => guest.evaluate(key => JSON.parse(localStorage.getItem(key) ?? "null"), passKey);
  const queuedForgets = () => guest.evaluate(key => Object.keys(localStorage).filter(item => item.startsWith(key + ".forget.")).length, passKey);
  const firstPassEndpoint = new URL("/api" + first.pathname.replace("/join/", "/invites/") + "/place", first).href;
  const attempts: { key: string; body: { passHash?: string } }[] = [];
  try {
    await guest.goto(first.href);
    const checkbox = guest.getByRole("checkbox", { name: /Remember this address on this device/ });
    await expect(checkbox).not.toBeChecked();
    await guest.getByRole("combobox", { name: "Join as" }).selectOption("drivers");
    await expect(checkbox).toHaveCount(0);
    await guest.getByRole("combobox", { name: "Join as" }).selectOption("requests");
    await expect(checkbox).not.toBeChecked();
    await guest.getByLabel("Name", { exact: true }).fill("Returning Pat");
    await chooseByKeyboard(guest, "Pickup address", "pickup alpha", "GROUPRIDE FIXTURE — Pickup Alpha");
    await checkbox.check();

    await guest.route("**/api/invites/*/requests", async route => {
      attempts.push({ key: route.request().headers()["idempotency-key"], body: route.request().postDataJSON() });
      if (attempts.length === 1) {
        const response = await route.fetch({ timeout: 5000 });
        expect(response.status()).toBe(201);
        expect(await response.json()).toMatchObject({ passSaved: true });
        await route.abort();
      } else {
        await route.continue();
      }
    });
    await guest.getByRole("button", { name: "Join as passenger" }).click();
    await expect(guest.getByText(/couldn’t confirm your registration/)).toBeVisible();
    expect(await stored()).toBeNull();
    await guest.reload();
    await guest.getByRole("button", { name: "Retry registration" }).click();
    await expect(guest.getByText(/You joined as a passenger/)).toBeVisible();
    expect(attempts).toHaveLength(2);
    expect(attempts[0]).toEqual(attempts[1]);
    const pass = await stored();
    expect(pass).toMatchObject({
      label: "GROUPRIDE FIXTURE — Pickup Alpha", secret: expect.stringMatching(/^[a-f0-9]{64}$/), expiresAt: expect.any(Number),
    });
    expect(attempts[0].body.passHash).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(attempts)).not.toContain(pass.secret);
    await guest.unroute("**/api/invites/*/requests");

    const searches: string[] = [];
    const passRequests: string[] = [];
    guest.on("request", request => {
      if (request.url().endsWith("/search")) searches.push(request.url());
      if (request.url().endsWith("/place")) passRequests.push(request.postDataJSON().action);
    });
    await guest.goto(second.href);
    const reuse = guest.getByRole("button", { name: /Use remembered pickup.*Pickup Alpha/ });
    await expect(reuse).toBeVisible();
    expect(passRequests).toEqual([]);
    await reuse.click();
    await expect(guest.getByText("Selected: GROUPRIDE FIXTURE — Pickup Alpha")).toBeVisible();
    await guest.getByLabel("Name", { exact: true }).fill("Returning Pat");
    await guest.getByRole("button", { name: "Join as passenger" }).click();
    await expect(guest.getByText(/You joined as a passenger/)).toBeVisible();
    expect(searches).toEqual([]);
    expect(passRequests).toEqual(["use"]);
    expect((await stored()).expiresAt).toBeGreaterThan(pass.expiresAt);
    expect((await stored()).revision).toBe(pass.revision);

    await guest.goto(second.href);
    await guest.getByLabel("Name", { exact: true }).fill("Pat with a new pickup");
    await chooseByKeyboard(guest, "Pickup address", "pickup bravo", "GROUPRIDE FIXTURE — Pickup Bravo");
    await expect(checkbox).not.toBeChecked();
    await checkbox.check();
    const retirement = guest.waitForResponse(response => response.url().endsWith("/place") && response.ok()
      && response.request().postDataJSON().action === "forget");
    await guest.getByRole("button", { name: "Join as passenger" }).click();
    await expect(guest.getByText(/You joined as a passenger/)).toBeVisible();
    expect((await retirement).status()).toBe(200);
    await expect.poll(queuedForgets).toBe(0);
    expect((await guest.request.post(firstPassEndpoint, { data: { action: "use", secret: pass.secret } })).status()).toBe(404);
    const replacement = await stored();
    expect(replacement).toMatchObject({ label: "GROUPRIDE FIXTURE — Pickup Bravo" });
    expect(replacement.secret).not.toBe(pass.secret);
    expect(replacement.revision).not.toBe(pass.revision);

    const leave = guest.getByRole("button", { name: "Leave trip" });
    await expect(leave).toBeEnabled();
    guest.once("dialog", dialog => void dialog.accept());
    await leave.click();
    await expect(guest.getByRole("heading", { name: "You left the trip" })).toBeVisible();
    await guest.route("**/api/invites/*/place", route => route.abort("internetdisconnected"));
    const interrupted = guest.waitForEvent("requestfailed", request => request.url().endsWith("/place"));
    await guest.getByRole("button", { name: "Forget remembered address" }).click();
    await interrupted;
    await expect(guest.getByText("Remembered address removed from this browser.")).toBeVisible();
    const forgottenChoice = await stored();
    expect(forgottenChoice).toEqual({ revision: expect.any(String) });
    expect(forgottenChoice.revision).not.toBe(replacement.revision);
    await expect.poll(queuedForgets).toBe(1);
    await guest.unroute("**/api/invites/*/place");
    const retried = guest.waitForResponse(response => response.url().endsWith("/place") && response.ok());
    await guest.goto(first.href);
    expect((await retried).status()).toBe(200);
    await expect.poll(queuedForgets).toBe(0);
    await expect(reuse).toHaveCount(0);
    const forgotten = await guest.request.post(firstPassEndpoint,
      { data: { action: "use", secret: replacement.secret } });
    expect(forgotten.status()).toBe(404);
    expect(external).toEqual([]);
  } finally {
    await guest.close();
  }
});

const guestPickupKey = "groupride.guest-place.v1";
const fixturePickup = "GROUPRIDE FIXTURE — Pickup Alpha";

async function openGuestPassTrip(page: Page, guest: Page, name: string) {
  await createAddressTrip(page, name);
  const invite = new URL((await page.getByRole("link", { name: "Open invite" }).getAttribute("href"))!, page.url());
  await guest.goto(invite.href);
  const endpoint = new URL("/api" + invite.pathname.replace("/join/", "/invites/") + "/place", invite).href;
  return { invite, endpoint };
}

async function fillRememberedPickup(guest: Page, pickup = "Alpha") {
  await guest.getByLabel("Name", { exact: true }).fill("Fixture Pat");
  await chooseByKeyboard(guest, "Pickup address", `pickup ${pickup.toLowerCase()}`, `GROUPRIDE FIXTURE — Pickup ${pickup}`);
  await guest.getByRole("checkbox", { name: /Remember this address on this device/ }).check();
}

async function registerRememberedPickup(guest: Page, pickup = "Alpha") {
  await fillRememberedPickup(guest, pickup);
  await guest.getByRole("button", { name: "Join as passenger" }).click();
  await expect(guest.getByText(/You joined as a passenger/)).toBeVisible();
}

test("ISSUE-143: expired pickup labels disappear on expiry in an open invite and stay hidden on reload", async ({ page, browser }) => {
  const guest = await browser.newPage();
  try {
    const { invite } = await openGuestPassTrip(page, guest, "Expiring guest pickup");
    await registerRememberedPickup(guest);
    const pass = await guest.evaluate(key => JSON.parse(localStorage.getItem(key)!), guestPickupKey);
    await guest.clock.setFixedTime(new Date(pass.expiresAt - 100));
    await guest.goto(invite.href);
    const reuse = guest.getByRole("button", { name: /Use remembered pickup.*Pickup Alpha/ });
    await expect(reuse).toBeVisible();

    const requests: string[] = [];
    guest.on("request", request => { if (request.url().endsWith("/place")) requests.push(request.url()); });
    await guest.clock.setFixedTime(new Date(pass.expiresAt));
    await expect(reuse).toHaveCount(0);
    await expect(guest.getByText(fixturePickup)).toHaveCount(0);
    await guest.reload();
    await expect(guest.getByRole("button", { name: /Use remembered pickup/ })).toHaveCount(0);
    expect(requests).toEqual([]);

    // A pre-fix browser entry has no reliable expiry and must hide its label.
    await guest.evaluate(({ key, secret, label }) => localStorage.setItem(key, JSON.stringify({ secret, label })),
      { key: guestPickupKey, secret: pass.secret, label: pass.label });
    await guest.reload();
    await expect(guest.getByRole("button", { name: "Use remembered pickup", exact: true })).toBeVisible();
    await expect(guest.getByText(fixturePickup)).toHaveCount(0);
    expect(requests).toEqual([]);
  } finally {
    await guest.close();
  }
});

test("ISSUE-144: mismatched provider keeps the browser pass for compatible use and Forget", async ({ page, browser }) => {
  const guest = await browser.newPage();
  const setupUrl = process.env.TEST_SETUP_DATABASE_URL!;
  assertLocalTarget(setupUrl, testDatabase, setupRole);
  const admin = createPool(setupUrl, 1);
  try {
    const { invite, endpoint } = await openGuestPassTrip(page, guest, "Provider mismatch guest pickup");
    await registerRememberedPickup(guest);
    const original = await guest.evaluate(key => localStorage.getItem(key)!, guestPickupKey);
    const { secret } = JSON.parse(original);
    const hash = createHash("sha256").update(secret).digest("hex");
    expect((await admin.query("UPDATE place_passes SET provider='geoapify' WHERE pass_hash=$1", [hash])).rowCount).toBe(1);
    await guest.goto(invite.href);
    const reuse = guest.getByRole("button", { name: /Use remembered pickup.*Pickup Alpha/ });
    await reuse.click();
    await expect(guest.getByText(/This trip uses a different address provider/)).toBeVisible();
    expect(await guest.evaluate(key => localStorage.getItem(key), guestPickupKey)).toBe(original);

    // Restore the compatible fixture provider without making a live request.
    await admin.query("UPDATE place_passes SET provider='fixture' WHERE pass_hash=$1", [hash]);
    await reuse.click();
    await expect(guest.getByText(`Selected: ${fixturePickup}`)).toBeVisible();
    await admin.query("UPDATE place_passes SET provider='geoapify' WHERE pass_hash=$1", [hash]);
    const forgotten = guest.waitForResponse(response => response.url() === endpoint && response.request().postDataJSON().action === "forget");
    await guest.getByRole("button", { name: "Forget remembered address" }).click();
    expect((await forgotten).status()).toBe(200);
    expect((await admin.query("SELECT 1 FROM place_passes WHERE pass_hash=$1", [hash])).rowCount).toBe(0);
  } finally {
    await guest.close();
    await admin.end();
  }
});

test("ISSUE-145: failed browser installation keeps cleanup through reload while registration completes", async ({ page, browser }) => {
  const guest = await browser.newPage();
  try {
    const { endpoint } = await openGuestPassTrip(page, guest, "Guest pickup storage failure");
    await guest.evaluate(key => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if (this === localStorage && name.startsWith(key)) throw new DOMException("Test storage failure", "QuotaExceededError");
        setItem.call(this, name, value);
      };
    }, guestPickupKey);
    await guest.route(endpoint, route => route.abort("internetdisconnected"));
    const missedDelete = guest.waitForEvent("requestfailed", request => request.url() === endpoint);
    await registerRememberedPickup(guest);
    const { secret } = (await missedDelete).postDataJSON();
    await expect(guest.getByText(/This browser couldn’t remember the address/)).toBeVisible();
    await expect(guest.getByLabel("Private registration link")).toBeVisible();
    const queueKey = guestPickupKey + ".forget." + secret;
    expect(await guest.evaluate(key => sessionStorage.getItem(key), queueKey)).toBe("1");
    expect(await guest.evaluate(key => localStorage.getItem(key), guestPickupKey)).toBeNull();
    expect(await guest.evaluate(() => sessionStorage.getItem("groupride.pending.v1"))).toBeNull();
    expect((await guest.request.post(endpoint, { data: { action: "use", secret } })).status()).toBe(200);

    await guest.unroute(endpoint);
    const retried = guest.waitForResponse(response => response.url() === endpoint && response.request().postDataJSON().action === "forget");
    await guest.reload();
    expect((await retried).status()).toBe(200);
    await expect.poll(() => guest.evaluate(key => sessionStorage.getItem(key), queueKey)).toBeNull();
    expect((await guest.request.post(endpoint, { data: { action: "use", secret } })).status()).toBe(404);
    await expect(guest.getByLabel("Private registration link")).toBeVisible();
  } finally {
    await guest.close();
  }
});

for (const expired of [false, true]) {
  test(`ISSUE-146: ${expired ? "expired" : "unexpired"} receipt recovery preserves the newer pickup in another tab`, async ({ page, browser }) => {
    const context = await browser.newContext();
    const first = await context.newPage();
    const second = await context.newPage();
    try {
      const { endpoint } = await openGuestPassTrip(page, first, "Older guest registration");
      await fillRememberedPickup(first);
      let expiresAt: number;
      await first.route("**/api/invites/*/requests", async route => {
        const receipt = await route.fetch();
        expect(receipt.status()).toBe(201);
        const body = await receipt.json();
        expect(body.passSaved).toBe(true);
        expiresAt = body.passExpiresAt;
        await route.abort();
      }, { times: 1 });
      await first.getByRole("button", { name: "Join as passenger" }).click();
      await expect(first.getByText(/couldn’t confirm your registration/)).toBeVisible();
      const previous = await first.evaluate(() => JSON.parse(sessionStorage.getItem("groupride.pending.v1")!));
      const newer = await openGuestPassTrip(page, second, "Newer guest registration");
      await registerRememberedPickup(second, "Bravo");
      const saved = await second.evaluate(key => JSON.parse(localStorage.getItem(key)!), guestPickupKey);
      if (expired) await first.clock.setFixedTime(new Date(expiresAt!));

      const forgotten: string[] = [];
      first.on("request", request => {
        if (request.url() === endpoint && request.postDataJSON().action === "forget") {
          forgotten.push(request.postDataJSON().secret);
        }
      });
      const deleted = first.waitForResponse(response => response.url() === endpoint && response.ok());
      await first.getByRole("button", { name: "Retry registration" }).click();
      await expect(first.getByText(/You joined as a passenger/)).toBeVisible();
      expect((await deleted).status()).toBe(200);
      expect([...new Set(forgotten)]).toEqual([previous.guestPass.secret]);
      expect(await first.evaluate(key => JSON.parse(localStorage.getItem(key)!), guestPickupKey)).toEqual(saved);
      expect((await second.request.post(newer.endpoint, { data: { action: "use", secret: saved.secret } })).status()).toBe(200);
      await second.goto(newer.invite.href);
      await expect(second.getByRole("button", { name: /Use remembered pickup.*Pickup Bravo/ })).toBeVisible();
    } finally {
      await context.close();
    }
  });
}

test("ISSUE-147: explicit Forget hides the label and retries from session storage when the local queue is full", async ({ page, browser }) => {
  const guest = await browser.newPage();
  try {
    const { invite, endpoint } = await openGuestPassTrip(page, guest, "Forget with full local storage");
    await registerRememberedPickup(guest);
    const saved = await guest.evaluate(key => JSON.parse(localStorage.getItem(key)!), guestPickupKey);
    const queueKey = guestPickupKey + ".forget." + saved.secret;
    await guest.goto(invite.href);
    await expect(guest.getByRole("button", { name: /Use remembered pickup.*Pickup Alpha/ })).toBeVisible();
    await guest.evaluate(key => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if (this === localStorage && name === key) throw new DOMException("Test storage failure", "QuotaExceededError");
        setItem.call(this, name, value);
      };
    }, queueKey);
    await guest.route(endpoint, route => route.abort("internetdisconnected"), { times: 1 });
    const missed = guest.waitForEvent("requestfailed", request => request.url() === endpoint);
    await guest.getByRole("button", { name: "Forget remembered address" }).click();
    expect((await missed).postDataJSON()).toEqual({ action: "forget", secret: saved.secret });
    await expect(guest.getByRole("button", { name: /Use remembered pickup/ })).toHaveCount(0);
    await expect(guest.getByText(/removed from this browser/)).toBeVisible();
    expect(await guest.evaluate(key => sessionStorage.getItem(key), queueKey)).toBe("1");
    expect(await guest.evaluate(key => JSON.parse(localStorage.getItem(key)!), guestPickupKey))
      .toEqual({ revision: expect.any(String) });

    const retried = guest.waitForResponse(response => response.url() === endpoint && response.ok());
    await guest.reload();
    expect((await retried).status()).toBe(200);
    await expect.poll(() => guest.evaluate(key => sessionStorage.getItem(key), queueKey)).toBeNull();
    expect((await guest.request.post(endpoint, { data: { action: "use", secret: saved.secret } })).status()).toBe(404);
  } finally {
    await guest.close();
  }
});

test("ISSUE-148: a lost delete acknowledgement resumes cleanup after reload", async ({ page, browser }) => {
  const guest = await browser.newPage();
  try {
    const { invite, endpoint } = await openGuestPassTrip(page, guest, "Guest pickup cleanup replay");
    await fillRememberedPickup(guest);
    await guest.evaluate(key => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if (name === key || name.startsWith(key + ".forget.")) throw new DOMException("Test storage failure", "QuotaExceededError");
        setItem.call(this, name, value);
      };
    }, guestPickupKey);
    await guest.route(endpoint, async route => {
      expect(route.request().postDataJSON().action).toBe("forget");
      const committed = await route.fetch();
      expect(committed.status()).toBe(200);
      await route.abort();
    }, { times: 1 });
    await guest.getByRole("button", { name: "Join as passenger" }).click();
    await expect(guest.getByText(/registration succeeded.*Retry to finish/)).toBeVisible();
    const pending = await guest.evaluate(() => JSON.parse(sessionStorage.getItem("groupride.pending.v1")!));
    expect(pending.guestPass.cleanupPending).toBe(true);
    const { secret } = pending.guestPass;
    expect((await guest.request.post(endpoint, { data: { action: "use", secret } })).status()).toBe(404);

    await guest.reload();
    const removed = guest.waitForResponse(response => response.url() === endpoint && response.ok());
    await guest.getByRole("button", { name: "Retry registration" }).click();
    await expect(guest.getByText(/You joined as a passenger/)).toBeVisible();
    expect((await removed).request().postDataJSON()).toEqual({ action: "forget", secret });
    expect(await guest.evaluate(key => localStorage.getItem(key), guestPickupKey)).toBeNull();
    expect(await guest.evaluate(() => sessionStorage.getItem("groupride.pending.v1"))).toBeNull();
    await guest.goto(invite.href);
    await expect(guest.getByRole("button", { name: /Use remembered pickup/ })).toHaveCount(0);
  } finally {
    await guest.close();
  }
});

for (const sameRegistration of [true, false]) {
  test(`ISSUE-149: confirmed Forget of ${sameRegistration ? "the recovered pickup" : "a different pickup"} fences an older receipt`, async ({ page, browser }) => {
    const context = await browser.newContext();
    const first = await context.newPage();
    const second = await context.newPage();
    const pendingKey = "groupride.pending.v1";
    const readChoice = (guest: Page) => guest.evaluate(key => JSON.parse(localStorage.getItem(key) ?? "null"), guestPickupKey);
    const reuse = (guest: Page) => guest.getByRole("button", { name: /Use remembered pickup/ });
    try {
      const alpha = await openGuestPassTrip(page, first, "Original pending pickup");
      expect(await readChoice(first)).toBeNull();
      await fillRememberedPickup(first);
      await first.route("**/api/invites/*/requests", async route => {
        const receipt = await route.fetch();
        expect(receipt.status()).toBe(201);
        expect(await receipt.json()).toMatchObject({ passSaved: true });
        await route.abort();
      }, { times: 1 });
      await first.getByRole("button", { name: "Join as passenger" }).click();
      await expect(first.getByText(/couldn’t confirm your registration/)).toBeVisible();
      const pending = (await first.evaluate(key => sessionStorage.getItem(key), pendingKey))!;
      const { secret } = JSON.parse(pending).guestPass;

      let laterEndpoint = alpha.endpoint;
      if (sameRegistration) {
        await second.goto(alpha.invite.href);
        await second.evaluate(({ key, pending }) => sessionStorage.setItem(key, pending), { key: pendingKey, pending });
        await second.reload();
        await second.getByRole("button", { name: "Retry registration" }).click();
        await expect(second.getByText(/You joined as a passenger/)).toBeVisible();
      } else {
        laterEndpoint = (await openGuestPassTrip(page, second, "Later remembered pickup")).endpoint;
        await registerRememberedPickup(second, "Bravo");
      }
      const installed = await readChoice(second);
      expect(installed.label).toBe(sameRegistration ? fixturePickup : "GROUPRIDE FIXTURE — Pickup Bravo");
      const forgotten = second.waitForResponse(response => response.url() === laterEndpoint && response.ok()
        && response.request().postDataJSON().action === "forget");
      await second.getByRole("button", { name: "Forget remembered address" }).click();
      expect((await forgotten).request().postDataJSON().secret).toBe(installed.secret);
      const empty = await readChoice(second);
      expect(empty).toEqual({ revision: expect.any(String) });
      expect(empty.revision).not.toBe(installed.revision);
      await expect.poll(() => second.evaluate(key => Object.keys(localStorage).some(item => item.startsWith(key + ".forget.")), guestPickupKey))
        .toBe(false);
      expect((await first.request.post(alpha.endpoint, { data: { action: "use", secret } })).status())
        .toBe(sameRegistration ? 404 : 200);

      const cleanup = first.waitForResponse(response => response.url() === alpha.endpoint && response.ok()
        && response.request().postDataJSON().action === "forget");
      await first.getByRole("button", { name: "Retry registration" }).click();
      await expect(first.getByText(/You joined as a passenger/)).toBeVisible();
      await expect(first.getByLabel("Private registration link")).toBeVisible();
      expect((await cleanup).request().postDataJSON().secret).toBe(secret);
      expect(await readChoice(first)).toEqual(empty);
      expect((await first.request.post(alpha.endpoint, { data: { action: "use", secret } })).status()).toBe(404);
      await first.goto(alpha.invite.href);
      await expect(reuse(first)).toHaveCount(0);
      await expect(first.getByText(fixturePickup)).toHaveCount(0);

      // A new submission observed the empty revision and can save a pickup again.
      if (!sameRegistration) {
        await registerRememberedPickup(first, "Bravo");
        const fresh = await readChoice(first);
        expect(fresh.label).toBe("GROUPRIDE FIXTURE — Pickup Bravo");
        expect(fresh.revision).not.toBe(empty.revision);
      }
    } finally {
      await context.close();
    }
  });
}
