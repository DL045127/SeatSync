import { appPool, readJsonBody, rejectCrossSite, runPreview } from "../../../../http.ts";
import { PreviewDeadline } from "../../../../../../db/deadline.ts";
import { publishPlanParticipantChange } from "../../../../../../trips/preview.ts";
import { workspaceSecret } from "../../../../../../workspaces/service.ts";

export const runtime = "nodejs";

export async function POST(request: Request, { params }: { params: Promise<{ tripId: string }> }): Promise<Response> {
  const crossSite = rejectCrossSite(request);
  if (crossSite) return crossSite;
  const deadline = new PreviewDeadline();
  return runPreview(async () => {
    const body = await readJsonBody(request, deadline);
    if (body instanceof Response) return body;
    const { tripId } = await params;
    return publishPlanParticipantChange(appPool(), tripId, body, deadline, workspaceSecret(request));
  });
}
