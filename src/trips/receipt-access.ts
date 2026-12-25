import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { authorizeOrganizer, authorizeTripOwner, inaccessibleTrip, recheckOrganizer, type TripCaller } from "../auth/authorization.ts";
import { AuthDenial, authRequired } from "../auth/session.ts";
import { databaseNow } from "../auth/limits.ts";
import * as repo from "./repository.ts";
import type { MutationRequest } from "./mutation.ts";
import type { TrafficIngress } from "../deployment/admission.ts";

export type ReceiptScope = "historical" | "legacy" | "organizer" | "guest";
export type ReceiptMetadata = {
  request_fingerprint: string;
  outcome: "applied" | "not_applied";
  auth_scope: ReceiptScope;
  organizer_id: string | null;
  guest_invite_digest: Buffer | null;
  trip_id: string | null;
  payload_state: "live" | "expired" | "redacted";
};

export type MutationAccess = {
  caller?: TripCaller;
  recovery?: "probe" | "adopt";
  ingress?: TrafficIngress;
  guestLeave?: { role: "driver" | "passenger"; tokenHash: string };
};
const digest = (domain: string, id: string) => createHash("sha256").update(domain + id).digest();
const legacy = { scope: "legacy" } as const;

export async function receiptMetadata(client: PoolClient, key: string) {
  return (await client.query<ReceiptMetadata>(`
    SELECT request_fingerprint, outcome, auth_scope, organizer_id, guest_invite_digest, trip_id, payload_state
    FROM mutation_receipts WHERE request_key=$1
  `, [key])).rows[0];
}

export async function authorizeMutation(
  client: PoolClient, request: MutationRequest, fingerprint: string, access: MutationAccess,
) {
  const [, , family, routeId, action] = request.canonicalRoute.split("/");
  const guest = family === "invites";
  const create = family === "trips" && !routeId;
  const claim = family === "trips" && action === "claim";
  const caller = access.caller ?? legacy;
  const organizerId = !guest && caller.scope === "organizer" ? caller.organizerId : null;
  const guestDigest = guest ? digest("guest-invite-v1:", routeId) : null;
  const scope: ReceiptScope = guest ? "guest" : caller.scope;
  const session = !guest && caller.scope === "organizer" ? await authorizeOrganizer(client, caller, true) : undefined;

  function checkReceipt(row: ReceiptMetadata | undefined) {
    if (!row) return;
    if (row.auth_scope === "organizer") {
      if (!session || row.organizer_id !== organizerId) throw inaccessibleTrip();
      return;
    }
    if (row.request_fingerprint !== fingerprint) throw inaccessibleTrip();
    if (row.auth_scope === "guest") {
      if (!guestDigest || !row.guest_invite_digest?.equals(guestDigest)) throw inaccessibleTrip();
    } else if (row.auth_scope === "legacy" && guest) {
      throw inaccessibleTrip();
    }
    if (!guest && row.organizer_id && row.organizer_id !== organizerId) throw inaccessibleTrip();
  }

  const before = await receiptMetadata(client, request.requestKey);
  checkReceipt(before);
  if (before?.request_fingerprint === fingerprint && routeId && !guest && before.trip_id && before.trip_id !== routeId) throw inaccessibleTrip();
  const lookupId = routeId ?? before?.trip_id;
  const trip = lookupId ? await repo.lockTrip(client,lookupId,guest,true) : undefined;
  if (session) await recheckOrganizer(client,session);
  const after = await receiptMetadata(client,request.requestKey);
  checkReceipt(after);
  const exact = after?.request_fingerprint === fingerprint;
  if (exact && trip && after.trip_id && after.trip_id !== trip.id) throw inaccessibleTrip();
  const detachedGuestReceipt = guest && exact && after.auth_scope === "historical"
    && after.payload_state === "redacted" && after.trip_id === null;
  let expired = !!trip?.expires_at && new Date(trip.expires_at) <= await databaseNow(client);

  if (trip) {
    if (guest) {
      if (access.guestLeave) {
        const proof=await repo.findGuestRegistration(client,trip.id,access.guestLeave.role,access.guestLeave.tokenHash);
        if (!proof) throw inaccessibleTrip();
      }
      if (detachedGuestReceipt) {
        await client.query("SELECT public.restore_redacted_guest_receipt_trip($1,$2,$3)",
          [request.requestKey, fingerprint, routeId]);
      }
    } else if (claim) {
      if (!session) throw authRequired();
      if (trip.organizer_id && trip.organizer_id !== organizerId) throw inaccessibleTrip();
    } else if (trip.organizer_id !== null || !session || !exact || after.auth_scope === "organizer") {
      authorizeTripOwner(caller,trip.organizer_id);
    }
  } else if (routeId) {
    if (guest) {
      if (exact && after.payload_state === "expired") {
        // A matching receipt proves the retry even after the credential rows
        // have been deleted.
        expired = true;
      } else if (detachedGuestReceipt) {
        const proof = await client.query("SELECT 1 FROM expired_trip_scopes WHERE invite_digest=$1",
          [digest("expired-invite-v1:", routeId)]);
        expired = proof.rowCount === 1;
        // A purge predating migration 018 may have left no invite evidence.
        // The exact registration retry can still resolve its original failure
        // without treating the absent invite as proof of expiration.
        const registration = request.method === "POST" && (action === "drivers" || action === "requests");
        if (!expired && (!registration || after.outcome !== "not_applied")) throw inaccessibleTrip();
      } else throw inaccessibleTrip();
    } else {
      const tombstone=(await client.query<{organizer_id:string|null}>(
        "SELECT organizer_id FROM expired_trip_scopes WHERE trip_digest=$1",
        [digest("expired-trip-v1:",routeId)])).rows[0];
      if (!tombstone) {
        // Migration 013 removed both the body and trip association before
        // organizer ownership existed. Its exact fingerprint still proves
        // the original route and request, solely for stripped expiry.
        const preOwnershipPurge = exact && after.auth_scope === "historical"
          && after.trip_id === null && after.organizer_id === null;
        const ownedExpiry = exact && after.auth_scope === "organizer" && !!session;
        if (!exact || after.payload_state !== "expired" || (!preOwnershipPurge && !ownedExpiry)) throw inaccessibleTrip();
      } else {
        authorizeTripOwner(caller,tombstone.organizer_id);
      }
      expired=true;
    }
  } else if (create) {
    if (!exact && !session) throw authRequired();
    if (lookupId && !trip && after?.payload_state !== "expired") throw inaccessibleTrip();
    expired ||= exact && after.payload_state === "expired";
  }

  if (!after && create && access.recovery !== undefined && !session) throw authRequired();
  if (access.recovery === "adopt" && !session) throw authRequired();
  if (!after && access.recovery === "probe") throw new AuthDenial(409,"NO_RECEIPT","No completed operation was found.");
  // If another tab deleted the trip first, resolve the authenticated owner's
  // pending deletion with a stripped expired receipt, even after purge.
  if (!after && expired && (guest || claim || (scope === "organizer" && request.method !== "DELETE" && access.recovery !== "adopt"))) throw inaccessibleTrip();
  if (!after && !create && !trip && !expired) throw inaccessibleTrip();
  return { trip, existing: after, scope, organizerId, guestDigest, expired };
}
