import type { PoolClient } from "pg";
import { projectMatchInput } from "../matching/index.ts";
import { projectAddressMatchInput, projectCoordinateAddressMatchInput } from "../matching/address.ts";
import { routingPolicyFor } from "../routing/index.ts";
import { EVIDENCE_SCHEMA, LEGACY_SCHEMA, assertSummaryMatchesEvidence, parseSummary, validateEvidence } from "./address-evidence.ts";
import { toAddressRoster, tripProvider } from "./address-roster.ts";
import * as repo from "./repository.ts";

export async function readZoneRoster(client: PoolClient, tripId: string) {
  const [drivers, requests, costs] = await Promise.all([
    repo.listDrivers(client, tripId),
    repo.listRequests(client, tripId),
    repo.listZoneCosts(client),
  ]);
  return {
    drivers: drivers.map(d => ({ id: d.id, zoneId: d.zone_id as string, seatCapacity: d.seat_capacity, active: d.active })),
    passengers: requests.map(r => ({ id: r.id, zoneId: r.zone_id as string, active: r.active })),
    zoneCosts: costs.map(c => ({ driverZoneId: c.driver_zone_id, passengerZoneId: c.passenger_zone_id, cost: c.cost })),
  };
}

/** Rebuild eligible edges from authoritative costs or a validated, frozen address quote. */
export async function readPlanInput(client: PoolClient, trip: repo.TripRow, preview: repo.PreviewRow, legacy = false) {
  if (trip.location_mode === "zone") {
    return { input: projectMatchInput(await readZoneRoster(client, trip.id)) };
  }
  if (preview.cost_unit !== "detour_seconds") throw new Error("Stored preview has the wrong cost unit.");
  const [drivers, requests] = await Promise.all([
    repo.listDrivers(client, trip.id),
    repo.listRequests(client, trip.id),
  ]);
  const roster = toAddressRoster(trip, drivers, requests);
  const provider = tripProvider(trip);
  const policy = routingPolicyFor(provider);
  const evidence = await repo.findPreviewEvidence(client, trip.id, preview.id);
  if ((evidence as { schema?: unknown } | null)?.schema !== (legacy ? LEGACY_SCHEMA : EVIDENCE_SCHEMA)) {
    throw new Error("Stored evidence disagrees with the preview identifier.");
  }
  const legs = validateEvidence(evidence, roster, policy);
  if (preview.routing_policy !== policy) throw new Error("Stored preview has another routing policy.");
  assertSummaryMatchesEvidence(
    parseSummary(preview.summary, { routingPolicy: policy, provider, algorithmVersion: preview.algorithm_version }),
    legs, roster, provider, policy,
  );
  const { input } = legacy
    ? projectAddressMatchInput(roster, legs, seconds => Math.floor(seconds + 0.5))
    : projectCoordinateAddressMatchInput(roster, legs);
  return { input, address: { roster, routingPolicy: policy, evidence, summary: preview.summary } };
}
