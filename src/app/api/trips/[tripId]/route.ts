import { inaccessibleTrip } from "../../../../auth/authorization.ts";
import { appPool, readJsonBody, readRequestKey, runMutation, runPreview, readOrganizerRequest, readMutationAccess } from "../../http.ts";
import { editTripDetails, getTripSnapshot } from "../../../../trips/service.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: Request, { params }: { params: Promise<{ tripId: string }> }): Promise<Response> {
  const key = readRequestKey(request);
  if (key instanceof Response) return key;
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  const { tripId } = await params;
  return runMutation(key, () => editTripDetails(appPool(), tripId, key, body, readMutationAccess(request)));
}

export async function GET(request: Request, { params }: { params: Promise<{tripId:string}> }) {
  const {tripId}=await params;
  return runPreview(async()=>{
    const snapshot=await getTripSnapshot(appPool(),tripId,readOrganizerRequest(request));
    if(!snapshot) throw inaccessibleTrip();
    return {httpStatus:200,body:{...snapshot,estimate:null}};
  });
}
