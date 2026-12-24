import { authRoute } from "../../../../auth/http.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return authRoute(request, "session");
}
