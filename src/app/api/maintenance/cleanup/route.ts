import { timingSafeEqual } from "node:crypto";
import { appPool } from "../../../../db/pool.ts";
import { isVercelRuntime } from "../../../../deployment/ingress.ts";
import { runMaintenance } from "../../../../deployment/maintenance.ts";

export const runtime = "nodejs";
export const maxDuration = 40;

const headers = { "Cache-Control": "no-store" };

export async function POST(request: Request): Promise<Response> {
  if (!isVercelRuntime()) return new Response(null, { status: 404, headers });
  const secret = process.env.CRON_SECRET;
  const supplied = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!secret || !/^[a-f0-9]{64}$/.test(secret) || !supplied ||
      !timingSafeEqual(Buffer.from(secret, "hex"), Buffer.from(supplied, "hex"))) {
    return new Response(null, { status: 401, headers });
  }
  try {
    const result = await runMaintenance(appPool(), request.signal);
    console.info(JSON.stringify({ event: "scheduled_cleanup", ...result }));
    return Response.json(result, { headers });
  } catch {
    // Do not log driver details, credentials, record identifiers or request headers.
    console.error(JSON.stringify({ event: "scheduled_cleanup", status: "failed" }));
    return Response.json({ status: "failed" }, { status: 503, headers });
  }
}
