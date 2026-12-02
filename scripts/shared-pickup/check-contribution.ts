// From the repository root on Node 26 with locked dependencies installed:
// node --import tsx scripts/shared-pickup/check-contribution.ts
// For the before run, copy this unchanged file into the same path in a
// checkout of 5897bed. The fixed roster and catalog use no random seed.
import { fixturePlace } from "../../src/locations/fixture-catalog.ts";
import type { AddressPoint, AddressRoster } from "../../src/matching/address.ts";
import { FIXTURE_POLICY_ID, fixtureRoutingAdapter } from "../../src/routing/fixture.ts";
import { computeAddressPreview } from "../../src/trips/address-preview.ts";

function fixtureId(index: number): string {
  return `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
}

function point(providerRef: string, index: number): AddressPoint {
  const place = fixturePlace(providerRef);
  if (!place) throw new Error(`Missing fixture place ${providerRef}`);
  return { id: fixtureId(index), providerRef, lat: place.lat, lon: place.lon };
}

const dana = fixtureId(1);
const eli = fixtureId(2);
const driverNames = new Map([[dana, "Dana"], [eli, "Eli"]]);
const roster: AddressRoster = {
  venue: point("fx-event-hall", 5),
  drivers: [
    { id: dana, active: true, seatCapacity: 2, maxDetourMinutes: 4, location: point("fx-delta", 6) },
    { id: eli, active: true, seatCapacity: 1, maxDetourMinutes: 4, location: point("fx-echo", 7) },
  ],
  passengers: [
    { id: fixtureId(3), active: true, location: point("fx-alpha", 8) },
    { id: fixtureId(4), active: true, location: point("fx-alpha", 9) },
  ],
};

const { algorithmVersion, optimal } = await computeAddressPreview(roster, {
  provider: "fixture",
  policyId: FIXTURE_POLICY_ID,
  adapter: fixtureRoutingAdapter,
}, undefined);

const driversUsed = [...new Set(optimal.assignments.map(({ driverId }) => driverId))].sort();
const chargeCount = "charges" in optimal ? optimal.charges.length : null;
const passed = optimal.matchedCount === 2 && optimal.totalCost === 230 &&
  driversUsed.length === 1 && driversUsed[0] === dana && chargeCount === 1;
console.log(JSON.stringify({
  algorithmVersion,
  matched: optimal.matchedCount,
  driversUsed: driversUsed.map(id => driverNames.get(id) ?? id),
  totalSeconds: optimal.totalCost,
  chargeCount,
  passed,
}));
process.exitCode = passed ? 0 : 1;
