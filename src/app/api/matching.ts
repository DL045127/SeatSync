import type { PreviewDeadline } from "../../db/deadline.ts";
import { readTrafficIngress } from "../../deployment/admission.ts";
import { admitMatchingTraffic } from "../../trips/preview.ts";
import { appPool, readOrganizerRequest } from "./http.ts";

export async function readMatchingRequest(request: Request, tripId: string, deadline: PreviewDeadline) {
  const caller = readOrganizerRequest(request);
  const ingress = readTrafficIngress(request);
  if (ingress) await admitMatchingTraffic(appPool(), tripId, caller, ingress, deadline);
  return caller;
}
