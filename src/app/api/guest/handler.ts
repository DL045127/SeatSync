import { after } from "next/server";
import { NormalizationError, normalizeUuid } from "../../../contracts/normalize.ts";
import { searchDeadline } from "../../../db/deadline.ts";
import { readTrafficIngress } from "../../../deployment/admission.ts";
import { manageGuestPass, purgeGuestPasses } from "../../../locations/place-passes.ts";
import { searchLocations } from "../../../locations/selection-service.ts";
import { addDriver, addRequest, getGuestTripStatus, getTripInvitation, leaveTrip } from "../../../trips/service.ts";
import { appPool, readJsonBody, readRequestKey, rejectCrossSite, rejectUntrustedHost, runMutation, runPreview } from "../http.ts";

function readEnvelope(input: unknown): { inviteId: string; payload: unknown } {
  if (!input || typeof input !== "object" || !("inviteId" in input) || !("payload" in input) || Object.keys(input).length !== 2) {
    throw new NormalizationError("Expected an invitation request.");
  }
  return { inviteId: normalizeUuid(input.inviteId), payload: input.payload };
}

export function handleGuestPost(request: Request, action: string, legacyInvite?: string): Promise<Response> | Response {
  const rejected = rejectUntrustedHost(request) ?? rejectCrossSite(request);
  if (rejected) return rejected;
  const mutation = action === "drivers" || action === "requests" || action === "leave";
  if (!mutation && action !== "invitation" && action !== "search" && action !== "place" && action !== "status") {
    return new Response(null, { status: 404 });
  }
  const deadline = action === "search" || action === "place" ? searchDeadline(request.signal) : undefined;
  const readBody = async () => {
    const input = await readJsonBody(request, deadline);
    if (input instanceof Response) return input;
    return legacyInvite === undefined ? readEnvelope(input) : { inviteId: legacyInvite, payload: input };
  };
  if (!mutation) return runPreview(async () => {
    const body = await readBody();
    if (body instanceof Response) return body;
    const { inviteId, payload } = body;
    const pool = appPool();
    if (action === "invitation") {
      const trip = await getTripInvitation(pool, inviteId);
      return { httpStatus: trip ? 200 : 404, body: trip ?? null };
    }
    if (action === "search") return searchLocations(pool, payload, undefined, deadline, inviteId);
    if (action === "place") return manageGuestPass(pool, inviteId, payload, deadline);
    return { httpStatus: 200, body: await getGuestTripStatus(pool, inviteId, payload) };
  });
  const key = readRequestKey(request);
  if (key instanceof Response) return key;
  // Body parsing may return an HTTP validation error, before any keyed work.
  return runPreview(async () => {
    const body = await readBody();
    if (body instanceof Response) return body;
    const { inviteId, payload } = body;
    return runMutation(key, async () => {
      const pool = appPool();
      if (action === "leave") return leaveTrip(pool, inviteId, key, payload);
      const register = action === "drivers" ? addDriver : addRequest;
      const result = await register(pool, inviteId, key, payload, true, { ingress: readTrafficIngress(request) });
      if (!result.replayed && (result.body as { passSaved?: boolean }).passSaved) {
        try { after(() => purgeGuestPasses(pool)); }
        catch { /* The receipt has already committed. */ }
      }
      return result;
    });
  });
}
