import { appPool, readJsonBody, readRequestKey, rejectCrossSite, rejectUntrustedHost, runMutation, runPreview } from "../../../http.ts";
import { searchDeadline } from "../../../../../db/deadline.ts";
import { readTrafficIngress } from "../../../../../deployment/admission.ts";
import { after } from "next/server";
import { manageGuestPass, purgeGuestPasses } from "../../../../../locations/place-passes.ts";
import { searchLocations } from "../../../../../locations/selection-service.ts";
import { addDriver, addRequest, getGuestTripStatus, leaveTrip } from "../../../../../trips/service.ts";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ inviteId: string; action: string }> },
): Promise<Response> {
  const rejected = rejectUntrustedHost(request) ?? rejectCrossSite(request);
  if (rejected) return rejected;
  const { inviteId, action } = await params;
  if (action === "search") {
    const deadline = searchDeadline(request.signal);
    return runPreview(async () => {
      const body = await readJsonBody(request, deadline);
      if (body instanceof Response) return body;
      return searchLocations(appPool(), body, undefined, deadline, inviteId);
    });
  }
  if (action === "place") {
    const deadline = searchDeadline(request.signal);
    return runPreview(async () => {
      const body = await readJsonBody(request, deadline);
      if (body instanceof Response) return body;
      return manageGuestPass(appPool(), inviteId, body, deadline);
    });
  }
  if (action === "status") {
    return runPreview(async () => {
      const body = await readJsonBody(request);
      if (body instanceof Response) return body;
      return { httpStatus: 200, body: await getGuestTripStatus(appPool(), inviteId, body) };
    });
  }
  if (action !== "drivers" && action !== "requests" && action !== "leave") return new Response(null, { status: 404 });
  const key = readRequestKey(request);
  if (key instanceof Response) return key;
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  if (action === "leave") return runMutation(key, () => leaveTrip(appPool(), inviteId, key, body));
  const register = action === "drivers" ? addDriver : addRequest;
  return runMutation(key, async () => {
    const pool = appPool();
    const result = await register(pool, inviteId, key, body, true, { ingress: readTrafficIngress(request) });
    if (!result.replayed && (result.body as { passSaved?: boolean }).passSaved) {
      try {
        after(() => purgeGuestPasses(pool));
      } catch {
        // The registration and its receipt have already committed.
      }
    }
    return result;
  });
}
