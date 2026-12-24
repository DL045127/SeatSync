import type { PoolClient } from "pg";
import { z } from "zod";
import type { MutationRequest } from "./mutation.ts";

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
const counter = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const base = z.strictObject({
  mutationVersion: counter.max(2147483647),
  operation: z.strictObject({ key: uuid, outcome: z.literal("applied") }),
});
const creation = base.extend({ id: uuid });
const guestDriver = creation.extend({ leaveToken: uuid.optional() });
const guestPassenger = guestDriver.extend({
  passSaved: z.boolean().optional(),
  passExpiresAt: counter.optional(),
});
const commit = base.extend({
  previewId: uuid,
  matchedCount: counter,
  totalCost: counter,
  costUnit: z.literal("detour_seconds").optional(),
});

export async function historicalSuccess(
  client: PoolClient,
  request: MutationRequest,
  value: unknown,
  status: number,
  tripId?: string,
) {
  if (!tripId) return;
  const [, , family, routeId, action, child] = request.canonicalRoute.split("/");
  if (request.method === "POST" && status === 201) {
    const guest = family === "invites";
    if (!routeId && family === "trips") {
      const result = creation.safeParse(value);
      if (result.success && result.data.operation.key === request.requestKey && result.data.id === tripId) return result.data;
      return;
    }
    if (action !== "drivers" && action !== "requests") return;
    const schema = guest ? (action === "requests" ? guestPassenger : guestDriver) : creation;
    const result = schema.safeParse(value);
    if (!result.success || result.data.operation.key !== request.requestKey) return;
    const body = result.data;
    const leaveToken = "leaveToken" in body ? body.leaveToken : undefined;
    const passExpiry = "passExpiresAt" in body ? body.passExpiresAt : undefined;
    const passSaved = "passSaved" in body ? body.passSaved : undefined;
    if ((passSaved !== undefined && !leaveToken) || (passSaved === true) !== (passExpiry !== undefined)) return;
    const check = await client.query<{ valid: boolean }>(`
      SELECT EXISTS(SELECT 1 FROM ${action === "drivers" ? "drivers" : "ride_requests"}
      WHERE id=$1 AND trip_id=$2 AND ($3::text IS NULL OR guest_leave_hash=encode(sha256(convert_to($3,'UTF8')),'hex'))) AS valid
    `, [body.id, tripId, leaveToken ?? null]);
    if (check.rows[0].valid) return body;
    return;
  }
  if (status !== 200) return;
  if (family === "trips" && action === "match" && child === "commit" && request.method === "POST") {
    const result = commit.safeParse(value);
    const { previewId } = request.normalizedBody as { previewId: string };
    if (!result.success || result.data.operation.key !== request.requestKey || result.data.previewId !== previewId) return;
    const check = await client.query("SELECT 1 FROM match_previews WHERE id=$1 AND trip_id=$2", [previewId, tripId]);
    if (check.rowCount === 1) return result.data;
    return;
  }
  const versionOnly =
    (family === "invites" && action === "leave" && request.method === "POST") ||
    (family === "trips" && (
      (request.method === "PATCH" && (!action || ["drivers", "requests"].includes(action))) ||
      (request.method === "POST" && (action === "expiry" || (action === "match" && child === "clear")))
    ));
  if (!versionOnly) return;
  const result = base.safeParse(value);
  if (result.success && result.data.operation.key === request.requestKey) return result.data;
}
