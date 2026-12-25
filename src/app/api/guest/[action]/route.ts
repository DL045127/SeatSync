import { handleGuestPost } from "../handler.ts";

export const runtime = "nodejs";

export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  return handleGuestPost(request, (await params).action);
}
