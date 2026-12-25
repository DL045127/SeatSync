import { deploymentEnvironment } from "../../../../../deployment/config.ts";
import { handleGuestPost } from "../../../guest/handler.ts";

export const runtime = "nodejs";

export async function POST(request: Request, { params }: { params: Promise<{ inviteId: string; action: string }> }) {
  if (deploymentEnvironment() !== "local") return new Response(null, { status: 404 });
  const { inviteId, action } = await params;
  return handleGuestPost(request, action, inviteId);
}
