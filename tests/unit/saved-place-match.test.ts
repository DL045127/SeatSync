import { expect, test } from "vitest";
import { fixtureSearch } from "../../src/locations/fixture-provider.ts";
import { matchSavedPlaces } from "../../src/locations/saved-place-match.ts";
import type { SavedPlaceView } from "../../src/locations/saved-places.ts";

const place = (label: string, street: string, city = "Fixtureville"): SavedPlaceView => ({
  id: label + city, label, detail: street, countryCode: "US", address: { street, city, state: "TX", postcode: "00001" },
  provider: "fixture", attribution: "Fictional catalog",
});

test("SC-11: house numbers, complete street and directional and locality qualifiers must match", () => {
  const stored = place("12 North Example Road", "12 North Example Road");
  const prefix = place("112 North Example Road", "112 North Example Road");
  for (const query of ["12 N Example Rd, Fixtureville, TX 00001", "12 North Example Road Fixtureville TX"]) {
    expect(matchSavedPlaces(query, [stored, prefix]).strict).toEqual([stored]);
  }
  for (const query of ["12 Example Road", "12 S Example Road", "12 North Example Road, Elsewhere", "12 North Example"]) {
    expect(matchSavedPlaces(query, [stored, prefix]).strict).toEqual([]);
  }
  expect(matchSavedPlaces("12 North Example Road", [prefix])).toEqual({ strict: [], partial: [prefix] });
  expect(() => matchSavedPlaces("12 Example Road or 112 Elsewhere Street", [stored, prefix])).toThrow();
});

test("SC-11: an exact venue name needs the specified locality or a single unqualified match", () => {
  const venue = place("Example Hall", "1 Place Street");
  const other = place("Example Hall", "2 Place Street", "Other City");
  const numeric = place("12 Example Hall", "3 Place Street");
  expect(matchSavedPlaces("example hall", [venue, other]).strict).toEqual([]);
  expect(matchSavedPlaces("example hall, Other City TX", [venue, other]).strict).toEqual([other]);
  expect(matchSavedPlaces("example hall, Other City", [venue]).strict).toEqual([]);
  expect(matchSavedPlaces('"12 Example Hall", TX', [numeric]).strict).toEqual([numeric]);
  expect(matchSavedPlaces("12 Example Hall", [numeric]).strict).toEqual([]);
});

test("ISSUE-140: an inline apartment and locality resolve the same building as provider search", () => {
  const venue = place("Event Hall", "100 Fixture Plaza");
  for (const query of ["100 Fixture Plaza Apt 4B Fixtureville TX", "100 Fixture Plaza Apt 4B, Fixtureville TX"]) {
    expect(matchSavedPlaces(query, [venue]).strict).toEqual([venue]);
    expect(fixtureSearch({ query, limit: 5 }).map(result => result.providerRef)).toContain("fx-event-hall");
  }
  expect(matchSavedPlaces("100 Fixture Plaza Apt 4B Austin TX", [venue]).strict).toEqual([]);
});
