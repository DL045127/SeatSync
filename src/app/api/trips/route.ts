import { appPool, runMutation, readJsonBody, readRequestKey, runPreview, readMutationAccess, readOrganizerRequest } from "../http.ts";
import { createTrip, listOrganizerTrips } from "../../../trips/service.ts";
import { readTrafficIngress } from "../../../deployment/admission.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const key = readRequestKey(request);
  if (key instanceof Response) return key;
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  return runMutation(key, () => createTrip(appPool(), key, body, {
    ...readMutationAccess(request), ingress: readTrafficIngress(request),
  }));
}

export function GET(request:Request) {
  return runPreview(async()=>{
    const {searchParams}=new URL(request.url);
    return {httpStatus:200,body:await listOrganizerTrips(appPool(),readOrganizerRequest(request),searchParams.get("cursor"),searchParams.get("limit"))};
  });
}
