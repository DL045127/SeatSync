import { appPool, readJsonBody, runTripPreview } from "../../../../http.ts";
import { readMatchingRequest } from "../../../../matching.ts";
import { PreviewDeadline } from "../../../../../../db/deadline.ts";
import { publishSavedPlanPreview } from "../../../../../../trips/preview.ts";

export const runtime = "nodejs";

export async function POST(request: Request, { params }: { params: Promise<{ tripId: string }> }): Promise<Response> {
  const deadline = new PreviewDeadline();
  return runTripPreview(async () => {
    const body = await readJsonBody(request, deadline);
    if (body instanceof Response) return body;
    const { tripId } = await params;
    return publishSavedPlanPreview(appPool(), tripId, body, deadline, await readMatchingRequest(request, tripId, deadline));
  });
}
