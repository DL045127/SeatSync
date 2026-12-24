import { authRoute } from "../../../../../auth/http.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(request: Request) {
  return authRoute(request, "email/request");
}
