import type { PoolClient } from "pg";
import { instanceSchema } from "../contracts/auth.ts";
import { authConfig } from "./config.ts";
import { databaseNow } from "./limits.ts";
import { AuthDenial, authRequired, cookieToken, findSession, liveSession, sessionChanged, type SessionRow } from "./session.ts";

/** An expected identity is only a constraint on the cookie-authenticated
 * session. It is never sufficient to authenticate a request by itself. */
export type OrganizerCaller = {
  scope: "organizer";
  token: string;
  instance: string;
  organizerId: string;
};
export type LegacyCaller = { scope: "legacy" };
export type TripCaller = OrganizerCaller | LegacyCaller;

export function organizerCaller(request: Request): OrganizerCaller {
  const config = authConfig();
  const token = cookieToken(request, config);
  if (!token) throw authRequired();
  const instance = instanceSchema.safeParse(request.headers.get("x-groupride-session"));
  const organizer = instanceSchema.safeParse(request.headers.get("x-groupride-organizer"));
  if (!instance.success || !organizer.success) throw sessionChanged();
  return { scope: "organizer", token, instance: instance.data, organizerId: organizer.data };
}

export function tripCaller(request: Request): TripCaller {
  if (request.headers.get("x-groupride-protocol") !== "2") {
    throw new AuthDenial(426, "UPGRADE_REQUIRED", "Reload the application to continue.");
  }
  if (request.headers.get("x-groupride-scope") === "legacy") return { scope: "legacy" };
  return organizerCaller(request);
}

export const inaccessibleTrip = () => new AuthDenial(404, "NOT_FOUND", "Trip not found.");

/** Call under the dataset guard, before acquiring a trip lock. The saved
 * session row must be checked again after any subsequent lock wait. */
export async function authorizeOrganizer(client: PoolClient, caller: OrganizerCaller, lock: boolean): Promise<SessionRow> {
  const row = await findSession(client, caller.token, lock ? "share" : undefined);
  if (!liveSession(row, await databaseNow(client))) throw authRequired();
  if (row.id !== caller.instance || row.user_id !== caller.organizerId) throw sessionChanged();
  return row;
}

export async function recheckOrganizer(client: PoolClient, row: SessionRow): Promise<void> {
  // For writes a FOR SHARE lock prevents concurrent revocation. Time can
  // nevertheless advance while waiting on the trip lock.
  if (!liveSession(row, await databaseNow(client))) throw authRequired();
}

export function authorizeTripOwner(caller: TripCaller, owner: string | null): void {
  if (caller.scope === "legacy") {
    if (owner !== null) throw authRequired();
    return;
  }
  if (owner !== caller.organizerId) throw inaccessibleTrip();
}
