import { appPool, rejectCrossSite, rejectUntrustedHost, runPreview } from "../../../http.ts";
import { deleteSavedPlace } from "../../../../../locations/saved-places.ts";
import { workspaceSecret } from "../../../../../workspaces/service.ts";

export const runtime = "nodejs";

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const rejected = rejectUntrustedHost(request) ?? rejectCrossSite(request);
  if (rejected) return rejected;
  return runPreview(async () => {
    const { id } = await params;
    const scope = Object.fromEntries(new URL(request.url).searchParams);
    await deleteSavedPlace(appPool(), workspaceSecret(request), id, scope);
    return { httpStatus: 200, body: { deleted: true } };
  });
}
