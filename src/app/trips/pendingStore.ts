// One tab-wide unresolved-operation record in sessionStorage, shared by trip
// creation and trip mutations (docs/ARCHITECTURE.md section 5: "Allow one
// unresolved mutation per tab"). A single key per tab enforces the one-pending
// invariant across the create page and the trip page, so a lost creation is
// recoverable with its original key and a second submission cannot bypass it.

import {
  normalizeCreateTrip, normalizeAddDriver, normalizeAddRequest, normalizeEditDriver,
  normalizeEditRequest, normalizeGuestLeave, normalizeTripDetails, normalizeCommit, normalizePlanVersion,
} from "../../contracts/index.ts";
import dataset from "../../../data/zones.json";
import type { PendingOperation } from "./reducer.ts";

// Versioned, tab-wide (not per-trip): the invariant is one operation per TAB.
const KEY = "groupride.pending.v1";

export type PendingScope = "guest" | "legacy" | "legacy-unbound" | "organizer";
export type StoredOperation = PendingOperation & {
  scope: PendingScope;
  organizerId?: string;
  adopt?: true;
};

const uuidSource = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const uuid = new RegExp(`^${uuidSource}$`, "i");
const inviteRoute = new RegExp(`^/api/invites/${uuidSource}/(drivers|requests|leave)$`);
const tripRoute = new RegExp(`^/api/trips/(${uuidSource})(/.*)?$`);

function routeScope(value: PendingOperation): "guest" | "trip" | null {
  if (!value || typeof value.key !== "string" || !uuid.test(value.key) ||
      typeof value.canonicalRoute !== "string" || !value.normalizedBody ||
      typeof value.normalizedBody !== "object" || Array.isArray(value.normalizedBody)) return null;
  if (inviteRoute.test(value.canonicalRoute)) {
    if (value.method !== "POST" || value.tripId !== null) return null;
    const body = value.normalizedBody as Record<string, unknown>;
    if (value.canonicalRoute.endsWith("/leave") &&
        (!(body.role === "driver" || body.role === "passenger") || typeof body.token !== "string")) return null;
    const pass = value.guestPass;
    if (pass && (!value.canonicalRoute.endsWith("/requests") || !/^[a-f0-9]{64}$/.test(pass.secret) ||
        typeof pass.label !== "string" ||
        (pass.previousRevision != null && typeof pass.previousRevision !== "string") ||
        (pass.previousSecret != null && !/^[a-f0-9]{64}$/.test(pass.previousSecret)) ||
        (pass.cleanupPending !== undefined && pass.cleanupPending !== true))) return null;
    return "guest";
  }
  if (value.guestPass) return null;
  if (value.canonicalRoute === "/api/trips") return value.method === "POST" && value.tripId === null ? "trip" : null;
  const match = tripRoute.exec(value.canonicalRoute);
  if (!match || match[1] !== value.tripId) return null;
  const suffix = match[2] ?? "";
  if (value.method === "DELETE" && !suffix) return "trip";
  if (value.method === "POST" && ["/drivers", "/requests", "/expiry", "/claim", "/match/commit", "/match/clear"].includes(suffix)) return "trip";
  if (value.method === "PATCH" && (!suffix || new RegExp(`^/(drivers|requests)/${uuidSource}$`).test(suffix))) return "trip";
  return null;
}

const zones = new Set(dataset.zones.map(zone => zone.id));

// Use the same transport validation as the server, without rewriting the
// original body. Tokens and canonical fingerprints are recovered unchanged.
function validBody(op: PendingOperation, route: "guest" | "trip") {
  const body = op.normalizedBody;
  const suffix = op.canonicalRoute.split("/").slice(4);
  try {
    if (op.canonicalRoute === "/api/trips") normalizeCreateTrip(body);
    else if (op.method === "PATCH") {
      if (!suffix.length) normalizeTripDetails(body);
      else if (suffix[0] === "drivers") normalizeEditDriver(body, zones);
      else normalizeEditRequest(body, zones);
    } else if (suffix[0] === "drivers") normalizeAddDriver(body, zones);
    else if (suffix[0] === "requests") normalizeAddRequest(body, zones, { byInvite: route === "guest" });
    else if (suffix[0] === "leave") normalizeGuestLeave(body);
    else if (suffix[1] === "commit") normalizeCommit(body);
    else if (suffix[1] === "clear") normalizePlanVersion(body);
    else if (Object.keys(body as object).length !== 0) return false;
    return true;
  } catch { return false; }
}

function valid(op: StoredOperation) {
  const route = routeScope(op);
  if (!route || !validBody(op, route)) return false;
  if (route === "guest") return op.scope === "guest" && !op.organizerId && !op.adopt;
  if (route !== "trip") return false;
  if (op.method === "DELETE" && (op.scope !== "organizer" || op.adopt !== undefined)) return false;
  if (op.scope === "organizer") return typeof op.organizerId === "string" && uuid.test(op.organizerId)
    && (op.adopt === undefined || op.adopt === true);
  return (op.scope === "legacy" || op.scope === "legacy-unbound") && !op.organizerId && !op.adopt
    && !op.canonicalRoute.endsWith("/claim");
}

function save(op: StoredOperation) {
  const { scope, organizerId, adopt, ...operation } = op;
  if (!valid(op)) throw new Error("Invalid pending operation.");
  sessionStorage.setItem(KEY, JSON.stringify({ version: 2, scope, organizerId, adopt, operation }));
}

function load(migrate = true): StoredOperation | null {
  const raw = sessionStorage.getItem(KEY);
  if (raw === null) return null;
  const envelope = JSON.parse(raw);
  if (envelope?.version === 2) {
    const op = { ...envelope.operation, scope: envelope.scope, organizerId: envelope.organizerId, adopt: envelope.adopt };
    if (valid(op)) return op;
  } else if (migrate && envelope && !("version" in envelope) && routeScope(envelope)) {
    const op: StoredOperation = { ...envelope, scope: routeScope(envelope) === "guest" ? "guest" : "legacy-unbound" };
    save(op);
    return op;
  }
  throw new Error("Unreadable pending operation.");
}

// Dispatch checks require an already migrated record to avoid rewriting changed storage.
export function readPending(migrate = true): StoredOperation | null {
  try { return load(migrate); } catch { return null; }
}

export type ClaimResult =
  | { ok: true }
  | { ok: false; reason: "blocked" | "occupied" };

export function samePending(first: StoredOperation | null, second: PendingOperation & Partial<Pick<StoredOperation, "scope" | "organizerId" | "adopt">>): boolean {
  return !!first && first.key === second.key && first.scope === second.scope &&
    first.organizerId === second.organizerId && first.adopt === second.adopt &&
    first.method === second.method && first.canonicalRoute === second.canonicalRoute &&
    first.tripId === second.tripId && JSON.stringify(first.normalizedBody) === JSON.stringify(second.normalizedBody) &&
    first.guestPass?.secret === second.guestPass?.secret &&
    first.guestPass?.label === second.guestPass?.label &&
    first.guestPass?.previousRevision === second.guestPass?.previousRevision &&
    first.guestPass?.previousSecret === second.guestPass?.previousSecret &&
    first.guestPass?.cleanupPending === second.guestPass?.cleanupPending;
}

export function claimSlot(op: PendingOperation | StoredOperation): ClaimResult {
  try {
    const existing = load();
    const next: StoredOperation = "scope" in op ? op : { ...op, scope: routeScope(op) === "guest" ? "guest" : "legacy" };
    if (existing && !samePending(existing, next)) return { ok: false, reason: "occupied" };
    save(next);
    return { ok: true };
  } catch { return { ok: false, reason: "blocked" }; }
}

/** Persist the cleanup phase only while the full original registration still owns the slot. */
export function markGuestPassCleanup(op: StoredOperation): StoredOperation | null {
  try {
    if (op.scope !== "guest" || !op.guestPass || !samePending(load(false), op)) return null;
    const cleanup: StoredOperation = { ...op, guestPass: { ...op.guestPass, cleanupPending: true } };
    save(cleanup);
    return cleanup;
  } catch { return null; }
}

export function adoptPending(expected: StoredOperation, organizerId: string): StoredOperation | null {
  try {
    const op = load(false);
    if (!op || !samePending(op, expected) || (op.scope !== "legacy-unbound" && op.scope !== "legacy")) return null;
    const bound: StoredOperation = { ...op, scope: "organizer", organizerId, adopt: true };
    save(bound);
    return bound;
  } catch { return null; }
}

/** Clear the slot only if it is still owned by `key` (release guard). */
export function clearPendingIfOwner(key: string): void {
  if (readPending()?.key === key) clearPending();
}

export function clearPending(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Best effort: a failed clear leaves the record for a later reload to see.
  }
}

/** The shape of a response body relevant to receipt resolution. */
export interface OperationResponse {
  operation?: { key?: string; outcome?: string };
  error?: { currentVersion?: number };
}

/**
 * The single receipt check used by BOTH pages (ISSUE-022). A pending operation
 * is resolved (and its storage slot cleared) ONLY when the response carries a
 * receipt-backed terminal outcome for the SAME key: `operation.key === sentKey`
 * and `operation.outcome` is `applied`, `not_applied` or `expired`. Everything else —
 * a 503, an `unknown` outcome, missing metadata (incl. a bare 500 or a
 * key-reuse 409), a mismatched key, or a network error — retains the exact
 * operation for same-key retry.
 */
export function isTerminalForKey(sentKey: string, body: OperationResponse): boolean {
  const op = body.operation;
  if (!op || typeof op.key !== "string") return false;
  if (op.key.toLowerCase() !== sentKey.toLowerCase()) return false;
  return op.outcome === "applied" || op.outcome === "not_applied" || op.outcome === "expired";
}

/** Whether sessionStorage can be written at all (SSR returns true optimistically). */
export function storageWritable(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const probe = "groupride.probe";
    window.sessionStorage.setItem(probe, "1");
    window.sessionStorage.removeItem(probe);
    load();
    return true;
  } catch {
    return false;
  }
}
