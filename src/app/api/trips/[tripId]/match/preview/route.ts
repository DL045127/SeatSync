import { appPool, readEmptyBody, runTripPreview, readOrganizerRequest } from "../../../../http.ts";
import { publishPreview, readCurrentPreview } from "../../../../../../trips/preview.ts";


export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ tripId: string }> },
): Promise<Response> {
  const { tripId } = await params;
  const previewId = new URL(request.url).searchParams.get("previewId") ?? "";
  return runTripPreview(() => readCurrentPreview(appPool(), tripId, previewId, readOrganizerRequest(request)));
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ tripId: string }> },
): Promise<Response> {
  // The preview contract takes no body ({}); reject non-empty/oversized/
  // malformed input (ISSUE-025) before doing any work.
  const bodyCheck = await readEmptyBody(request);
  if (bodyCheck instanceof Response) return bodyCheck;
  const { tripId } = await params;
  return runTripPreview(() => publishPreview(appPool(), tripId, undefined, readOrganizerRequest(request)));
}
