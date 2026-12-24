import { appPool, readEmptyBody, readMutationAccess, readRequestKey, runMutation } from "../../../http.ts";
import { claimTrip } from "../../../../../trips/service.ts";
import { audit } from "../../../../../auth/audit.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request:Request,{params}:{params:Promise<{tripId:string}>}) {
  const key=readRequestKey(request);
  if (key instanceof Response) return key;
  const invalid=await readEmptyBody(request);
  if(invalid) return invalid;
  const {tripId}=await params;
  const response = await runMutation(key,()=>claimTrip(appPool(),tripId,key,readMutationAccess(request)));
  audit("claim", response.status);
  return response;
}
