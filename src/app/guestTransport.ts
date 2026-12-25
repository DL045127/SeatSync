import { normalizeUuid } from "../contracts/normalize.ts";

export function inviteFromFragment(hash: string): string | null {
  const values = new URLSearchParams(hash.slice(1)).getAll("invite");
  if (values.length !== 1) return null;
  try { return normalizeUuid(values[0]); }
  catch { return null; }
}

type GuestAction = "invitation" | "drivers" | "requests" | "leave" | "status" | "place" | "search";

export function guestRequest(inviteId: string, action: GuestAction, payload: unknown, options?: {
  key?: string;
  signal?: AbortSignal;
}) {
  return fetch(`/api/guest/${action}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(options?.key && { "idempotency-key": options.key }) },
    body: JSON.stringify({ inviteId, payload }),
    cache: "no-store",
    signal: options?.signal,
  });
}
