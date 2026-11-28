import { appPool, rejectCrossSite, rejectUntrustedHost, runPreview } from "../../http.ts";
import { listSavedPlaces } from "../../../../locations/saved-places.ts";
import { workspaceSecret } from "../../../../workspaces/service.ts";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const rejected = rejectUntrustedHost(request) ?? rejectCrossSite(request);
  if (rejected) return rejected;
  return runPreview(async () => {
    const scope = Object.fromEntries(new URL(request.url).searchParams);
    return { httpStatus: 200, body: { places: await listSavedPlaces(appPool(), workspaceSecret(request), scope, request.signal) } };
  });
}
