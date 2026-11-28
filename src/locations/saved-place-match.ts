import { classifyLocationQuery, normalizeLocationText, streetKey, withoutTrailingUnit } from "./house-number.ts";
import { matchesPrimaryLine, matchesUsLocality } from "./us-locality.ts";
import type { SavedPlaceView } from "./saved-places.ts";

export function matchSavedPlaces(text: string, places: readonly SavedPlaceView[]) {
  const normalized = normalizeLocationText(text);
  const query = classifyLocationQuery(text);
  const partial = places.filter(place => [place.label, place.detail].some(value =>
    normalizeLocationText(value).includes(normalized)));
  const usPlaces = places.filter(place => place.countryCode === "US");
  if (query.kind === "address") {
    const strict = usPlaces.filter(({ address }) => {
      const prefix = query.houseNumber + " ";
      const line = normalizeLocationText(address.street ?? "");
      return !!query.street && line.startsWith(prefix)
        && matchesPrimaryLine(query.street, query.locality, address, street => streetKey(withoutTrailingUnit(street)) === streetKey(line.slice(prefix.length)));
    });
    return { strict, partial };
  }
  const name = query.kind === "named" ? query.name : normalized.split(",")[0].trim();
  const exact = usPlaces.filter(place => normalizeLocationText(place.label) === name);
  const strict = query.locality
    ? exact.filter(place => matchesUsLocality(query.locality!, place.address))
    : exact.length === 1 ? exact : [];
  return { strict, partial };
}
