import { appPool, readJsonBody, rejectCrossSite, rejectUntrustedHost, runPreview } from "../../../../http.ts";
import { selectSavedPlace } from "../../../../../../locations/saved-places.ts";
import { workspaceSecret } from "../../../../../../workspaces/service.ts";

export const runtime = "nodejs";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const rejected = rejectUntrustedHost(request) ?? rejectCrossSite(request);
  if (rejected) return rejected;
  return runPreview(async () => {
    const body = await readJsonBody(request);
    if (body instanceof Response) return body;
    const { id } = await params;
    return { httpStatus: 200, body: await selectSavedPlace(appPool(), workspaceSecret(request), id, body, request.signal) };
  });
}
