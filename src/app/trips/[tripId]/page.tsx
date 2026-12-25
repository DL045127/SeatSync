"use client";

import { Fragment, use, useCallback, useEffect, useReducer, useRef, useState, type DragEvent, type FormEvent } from "react";
import {
  type PendingOperation,
  canCommit,
  initialState,
  tripReducer,
} from "../reducer.ts";
import { LIMITS, normalizeTripDetails, type PlanEdit, type PlanExclusions, type PlanParticipantChange, type PlanParticipantSelection } from "../../../contracts/index.ts";
import { normalizeLabel } from "../../../contracts/normalize.ts";
import { GEOAPIFY_QUOTA_MESSAGE } from "../../../contracts/geoapify-quota.ts";
import type { StopCharge } from "../../../matching/types.ts";
import { Attribution } from "../../locations/Attribution.tsx";
import { LocationPicker, type Selection } from "../../locations/LocationPicker.tsx";
import { LegacyTripSearch, OrganizerNav, SessionView, useOrganizerView } from "../../organizer/SessionView.tsx";
import { legacyHeaders, openSignIn } from "../../organizer/browser.ts";
import { observeGeoapifyPause } from "../../locations/geoapifyPause.ts";
import { type CostUnit, formatCost, formatSeconds, formatTotal } from "../format.ts";
import { DepartureFields } from "../DepartureFields.tsx";
import {
  type OperationResponse,
  type StoredOperation,
  samePending,
  adoptPending,
  claimSlot,
  clearPendingIfOwner,
  isTerminalForKey,
  readPending,
  storageWritable,
} from "../pendingStore.ts";

/**
 * Validate a participant name with the SHARED label rules (NFC, trim,
 * code-point limit) before claiming the slot, so an over-length or blank name
 * is caught locally and never strands the tab on a receipt-free 400 (ISSUE-022).
 * Returns the normalized name, or null with the reason.
 */
function validateName(raw: string): { ok: true; value: string } | { ok: false; reason: string } {
  try {
    return { ok: true, value: normalizeLabel(raw, LIMITS.participantNameCodePoints) };
  } catch {
    return { ok: false, reason: `Name must be 1–${LIMITS.participantNameCodePoints} characters.` };
  }
}

interface Assignment { passengerId: string; driverId: string; cost: number }
interface MatchResult {
  assignments: Assignment[];
  unassignedPassengerIds: string[];
  matchedCount: number;
  totalCost: number;
  charges?: StopCharge[];
}
interface PreviewPayload {
  previewId: string;
  baseVersion: number;
  algorithmVersion: string;
  optimal: MatchResult;
  greedy: MatchResult;
  manual?: true;
  reopened?: true;
  exclusions?: PlanExclusions;
  participantChange?: true;
  costUnit?: CostUnit;
  [key: string]: unknown;
}

interface LocationView {
  label: string;
  detail: string;
  precision: string;
  provider: string;
  attribution: string;
}

interface Snapshot {
  id: string;
  inviteId: string;
  name: string;
  destinationLabel: string;
  departAt: string;
  detailsVersion: number;
  expiresAt?: string | null;
  version: number;
  status: "open" | "assigned" | "needs_rematch";
  planManuallyEdited?: boolean;
  planExclusions?: PlanExclusions;
  locationMode: "zone" | "address";
  costUnit: CostUnit;
  venue: LocationView | null;
  drivers: Array<{
    id: string;
    zoneId: string | null;
    location: LocationView | null;
    maxDetourMinutes: number | null;
    name: string;
    seatCapacity: number;
    active: boolean;
  }>;
  requests: Array<{
    id: string;
    zoneId: string | null;
    location: LocationView | null;
    name: string;
    active: boolean;
  }>;
  assignments: Array<{ requestId: string; driverId: string; pickupCost: number }>;
  stopCharges?: StopCharge[];
  totals: { matched: number; totalCost: number; seatsUsed: number; seatsAvailable: number };
  [key: string]: unknown;
}

type Driver = Snapshot["drivers"][number];
type Passenger = Snapshot["requests"][number];

const tripStatusLabels: Record<Snapshot["status"], string> = {
  open: "Open for registration",
  assigned: "Plan saved",
  needs_rematch: "Needs a new plan",
};

const departureFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium", timeStyle: "short", timeZone: "UTC",
});

function EstimateDetails({ snapshot, saved = false }: { snapshot: Snapshot; saved?: boolean }) {
  const locations = [snapshot.venue, ...snapshot.drivers.filter(d => d.active).map(d => d.location),
    ...snapshot.requests.filter(r => r.active).map(r => r.location)];
  const provider = snapshot.venue?.provider ?? "";
  return <p data-testid={saved ? "saved-estimate" : "preview-estimate"}>
    {saved ? "Saved estimate. " : ""}
    {provider === "fixture" ? "Fixture estimate: fictional driving times. " : "Estimated driving times. "}
    <Attribution provider={provider} sources={locations.flatMap(l => l ? [l.attribution] : [])} />
  </p>;
}

function InviteLink({ inviteId }: { inviteId: string }) {
  const path = `/join#invite=${inviteId}`;
  const [shareUrl, setShareUrl] = useState("");
  const [copied, setCopied] = useState(false);
  return (
    <section className="card invite-panel" aria-labelledby="invite-heading">
      <div>
        <h2 id="invite-heading">Invite people</h2>
        <p>Share this link so people can join as a driver or passenger.</p>
      </div>
      <div className="row-actions">
        <a href={path} className="invite-open">Open invite</a>
        <button type="button" className="primary" onClick={async () => {
          const url = new URL(path, window.location.origin).href;
          setShareUrl(url);
          setCopied(false);
          try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
          } catch {
            // The field below also supports copying on insecure local networks.
          }
        }}>Copy invite link</button>
      </div>
      {shareUrl && (
        <label className="invite-url">
          {copied ? "Invite link copied" : "Select and copy this invite link"}
          <input value={shareUrl} readOnly onFocus={event => event.target.select()} />
        </label>
      )}
    </section>
  );
}

function PlanCards({ assignments, stopCharges, drivers: rosterDrivers, passengers: rosterPassengers, exclusions, unit, saved = false, disabled, error, onEdit }: {
  assignments: Assignment[];
  stopCharges?: StopCharge[];
  drivers: Driver[];
  passengers: Passenger[];
  exclusions?: PlanExclusions;
  unit: CostUnit;
  saved?: boolean;
  disabled?: boolean;
  error?: string;
  onEdit?: (passengerId: string, driverId: string | null) => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredDriverId, setHoveredDriverId] = useState<string | null | undefined>();
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const drivers = rosterDrivers.filter(d => !exclusions?.driverIds.includes(d.id));
  const passengers = rosterPassengers.filter(p => !exclusions?.passengerIds.includes(p.id));
  const excludedNames = [
    ...rosterDrivers.filter(d => exclusions?.driverIds.includes(d.id)),
    ...rosterPassengers.filter(p => exclusions?.passengerIds.includes(p.id)),
  ].map(p => p.name);
  const byDriver = new Map<string, Assignment[]>();
  const driverByPassenger = new Map<string, string>();
  for (const assignment of assignments) {
    driverByPassenger.set(assignment.passengerId, assignment.driverId);
    const group = byDriver.get(assignment.driverId);
    if (group) group.push(assignment);
    else byDriver.set(assignment.driverId, [assignment]);
  }
  const people = new Map(passengers.map(passenger => [passenger.id, passenger]));
  const capacity = new Map(drivers.map(driver => [driver.id, driver.seatCapacity]));
  const unassigned = passengers.filter(passenger => !driverByPassenger.has(passenger.id));
  const editable = !!onEdit && !disabled;
  const selected = selectedId ? people.get(selectedId) : undefined;

  function canMove(passengerId: string | null, driverId: string | null) {
    return editable && !!passengerId && people.has(passengerId)
      && (driverByPassenger.get(passengerId) ?? null) !== driverId
      && (driverId === null || (byDriver.get(driverId)?.length ?? 0) < (capacity.get(driverId) ?? 0));
  }

  function resetSelection() {
    setDraggedId(null);
    setSelectedId(null);
    setHoveredDriverId(undefined);
  }

  function move(passengerId: string | null, driverId: string | null) {
    if (!passengerId || !canMove(passengerId, driverId)) return;
    resetSelection();
    onEdit?.(passengerId, driverId);
  }

  function dropTarget(driverId: string | null) {
    if (!onEdit) return undefined;
    return {
      "data-move-target": canMove(selectedId, driverId) || undefined,
      "data-drop-active": hoveredDriverId === driverId || undefined,
      onDragOver(event: DragEvent<HTMLElement>) {
        if (!canMove(draggedId, driverId)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        setHoveredDriverId(driverId);
      },
      onDragLeave(event: DragEvent<HTMLElement>) {
        if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
        setHoveredDriverId(current => current === driverId ? undefined : current);
      },
      onDrop(event: DragEvent<HTMLElement>) {
        if (!canMove(draggedId, driverId)) return;
        event.preventDefault();
        move(draggedId, driverId);
      },
    };
  }

  function passengerRow(passengerId: string, cost?: number) {
    const content = <>
      <span className="plan-passenger-name">{people.get(passengerId)?.name ?? passengerId}</span>
      {cost !== undefined && <span className="pickup-cost">{formatCost(unit, cost)}</span>}
    </>;
    if (!onEdit) return content;
    return (
      <button type="button" className="plan-passenger-row" draggable={editable} disabled={!editable}
        aria-pressed={selectedId === passengerId}
        onClick={() => setSelectedId(current => current === passengerId ? null : passengerId)}
        onDragStart={event => {
          setDraggedId(passengerId);
          setSelectedId(passengerId);
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData("text/plain", passengerId);
        }}
        onDragEnd={resetSelection}>
        {content}
      </button>
    );
  }

  return (
    <div className="plan-cards" onKeyDown={onEdit ? event => {
      if (event.key === "Escape") resetSelection();
    } : undefined}>
      {onEdit && passengers.length > 0 && (
        <p className="plan-move-hint" aria-live="polite">
          {selected ? `Choose a destination for ${selected.name}.` : "Drag a passenger, or select one and choose a driver or Unassigned."}
        </p>
      )}
      <div className="plan-grid" data-testid={saved ? "saved-assignments" : "preview-assignments"}>
        {drivers.length === 0 && <p className="empty-state">
          {rosterDrivers.length ? "No drivers included in this plan." : "No active drivers."}
        </p>}
        {drivers.map(driver => {
          const riders = byDriver.get(driver.id) ?? [];
          const stops = stopCharges?.filter(charge => charge.driverId === driver.id);
          return (
            <article key={driver.id} className="driver-plan" aria-label={driver.name} {...dropTarget(driver.id)}>
              <header>
                <h3>{onEdit ? <button type="button" className="plan-destination-button" disabled={!canMove(selectedId, driver.id)}
                  aria-label={selected ? `Move ${selected.name} to ${driver.name}` : undefined}
                  onClick={() => move(selectedId, driver.id)}>{driver.name}</button> : driver.name}</h3>
                <p>{riders.length} of {driver.seatCapacity} seats filled</p>
              </header>
              {riders.length ? (
                <ul>
                  {stops ? stops.map(({ stopId, cost, passengerIds }) => (
                    <li key={stopId} className="pickup-stop" data-testid="pickup-stop">
                      <ul aria-label="Passengers">
                        {passengerIds.map(id => <li key={id}>{passengerRow(id)}</li>)}
                      </ul>
                      <span className="pickup-address">{people.get(passengerIds[0])?.location?.label ?? "Pickup stop"}</span>
                      <span className="pickup-cost">{formatSeconds(cost)} estimated detour</span>
                    </li>
                  )) : riders.map(({ passengerId, cost }) => (
                    <li key={passengerId}>{passengerRow(passengerId, cost)}</li>
                  ))}
                </ul>
              ) : <p className="empty-state">No passengers assigned.</p>}
            </article>
          );
        })}
      </div>
      <p className="plan-unassigned" data-testid={saved ? "saved-unassigned" : "preview-unassigned"} {...dropTarget(null)}>
        {onEdit ? <button type="button" className="plan-destination-button" disabled={!canMove(selectedId, null)}
          aria-label={selected ? `Move ${selected.name} to Unassigned` : undefined}
          onClick={() => move(selectedId, null)}>Unassigned:</button> : "Unassigned:"}{" "}
        {unassigned.length ? unassigned.map((passenger, index) => (
          <Fragment key={passenger.id}>{index > 0 && ", "}{passengerRow(passenger.id)}</Fragment>
        )) : "none"}
      </p>
      {excludedNames.length > 0 && <p className="plan-move-hint" data-testid={saved ? "saved-excluded" : "preview-excluded"}>
        Excluded: {excludedNames.join(", ")}
      </p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

export default function TripPage({ params }: { params: Promise<{ tripId: string }> }) {
  const { tripId } = use(params);
  return <SessionView><TripDashboard key={tripId} tripId={tripId} /></SessionView>;
}

function TripDashboard({ tripId }: { tripId: string }) {
  // The storage probe runs once in the lazy initializer. On the server there is
  // no sessionStorage, so storageWritable() returns true optimistically; the
  // client value from this initializer is authoritative for actual blocking.
  const [storageBlocked, setStorageBlocked] = useState(() => !storageWritable());
  const view = useOrganizerView();
  const session = view?.state.kind === "signed-in" ? view.state.session : null;
  const [isLegacy, setLegacy] = useState(!session);
  const [recoveryOffer, setRecoveryOffer] = useState<{ operation: StoredOperation; scope: "legacy" | "organizer" } | null>(null);
  const [state, dispatch] = useReducer(tripReducer, tripId, initialState);
  const [message, setMessage] = useState<string | null>(null);
  const [planEditError, setPlanEditError] = useState<{ previewId: string; participantId?: string; message: string }>();
  const [reopenError, setReopenError] = useState<{ version: number; message: string }>();
  const [readError, setReadError] = useState(false);
  const [tripUnavailable, setTripUnavailable] = useState(false);
  const [editingTripVersion, setEditingTripVersion] = useState<number | null>(null);
  const [editing, setEditing] = useState<{ participant: Driver | Passenger; baseVersion: number } | null>(null);
  const snapshot = tripUnavailable ? null : state.snapshot as Snapshot | null;
  const editParticipant = editing?.participant;
  const currentParticipant = editParticipant && snapshot
    ? ("seatCapacity" in editParticipant ? snapshot.drivers : snapshot.requests)
        .find(participant => participant.id === editParticipant.id)
    : undefined;
  const editRoute = editParticipant ? participantRoute(editParticipant) : null;
  // The reducer holds the full accepted preview payload, so the rendered detail
  // and the committable reference are the same object (ISSUE-023). When the
  // reducer clears/rejects a preview, there is nothing to render.
  const previewDetail = state.preview as PreviewPayload | null;
  const previewStatusRef = useRef<HTMLParagraphElement>(null);
  const interactivePreviewId = (previewDetail?.manual || previewDetail?.reopened) && !previewDetail.participantChange
    ? previewDetail.previewId : undefined;
  useEffect(() => {
    if (interactivePreviewId) previewStatusRef.current?.focus();
  }, [interactivePreviewId]);

  // Allocate once per read, alongside the reducer's get/start. A render or
  // effect replay can still see an older reducer value while starts are queued.
  const readGenRef = useRef(0);
  const readsInFlight = useRef(0);

  const refresh = useCallback(async (deliberate = false) => {
    if (!view?.active()) return;
    const generation = ++readGenRef.current;
    readsInFlight.current += 1;
    dispatch({ type: "get/start" });
    try {
      const signal = AbortSignal.any([view.signal, AbortSignal.timeout(10_000)]);
      let legacy = !session;
      let res = await fetch(`/api/trips/${tripId}`, { headers: view.headers, cache: "no-store", signal });
      if (session && res.status === 404 && view.active()) {
        legacy = true;
        res = await fetch(`/api/trips/${tripId}`, { headers: legacyHeaders, cache: "no-store", signal });
      } else if (session && (res.status === 401 || res.status === 409)) {
        view.recheck();
        return;
      }
      if (!view.active()) return;
      if ((res.status === 401 || res.status === 404) && generation === readGenRef.current) setTripUnavailable(true);
      if (!res.ok) throw new Error("Trip read failed.");
      const body = (await res.json()) as Snapshot;
      if (!view.active()) return;
      if (generation === readGenRef.current) {
        setLegacy(legacy);
        setReadError(false);
        setTripUnavailable(false);
      }
      dispatch({ type: "get/received", generation, snapshot: body });
      if (deliberate && !legacy && generation === readGenRef.current) view.renewActivity();
    } catch {
      // ISSUE-023: a failed read must be visible and offer retry, not loop on
      // the loading message.
      if (view.active() && generation === readGenRef.current) setReadError(true);
    } finally {
      readsInFlight.current -= 1;
    }
  }, [tripId, view, session]);

  // On mount/reload: restore any pending op (tab-wide) that targets THIS trip,
  // then load the current snapshot.
  useEffect(() => {
    const op = readPending();
    if (op && op.tripId === tripId && (op.scope === "legacy" || op.scope === "legacy-unbound" ||
        op.scope === "organizer" && op.organizerId === session?.user.id)) {
      dispatch({ type: "pending/restore", operation: op });
    }
    // Initial data load on mount: fetching is the intended effect use.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh(view?.beginNavigation() ?? false);
  }, [tripId, refresh, session?.user.id, view]);

  useEffect(() => {
    if (state.pendingOperation) return;
    function refreshVisibleTrip() {
      if (document.visibilityState === "visible" && readsInFlight.current === 0) void refresh();
    }
    const timer = setInterval(refreshVisibleTrip, 2_000);
    document.addEventListener("visibilitychange", refreshVisibleTrip);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshVisibleTrip);
    };
  }, [refresh, state.pendingOperation]);

  // ISSUE-023: when the version floor rises past the shown snapshot (e.g. a
  // newer preview/conflict raised it), fetch a current snapshot to replace the
  // now-hidden one, so the page never strands on stale/empty data.
  useEffect(() => {
    if (
      state.highestObservedVersion > 0 &&
      !state.pendingOperation &&
      state.snapshot === null
    ) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void refresh();
    }
  }, [state.highestObservedVersion, state.snapshot, state.pendingOperation, refresh]);

  async function sendMutation(
    op: Omit<PendingOperation, "key" | "tripId">,
    existing?: StoredOperation,
    probe = false,
  ): Promise<boolean> {
    if (!view?.active()) return false;
    if (storageBlocked) {
      setMessage("Session storage is unavailable; mutations are blocked. Reads and previews still work.");
      return false;
    }
    const claimTrip = op.canonicalRoute.endsWith("/claim");
    const ownerScope = !isLegacy || claimTrip;
    if (!existing && ownerScope && !session) return false;
    const key = existing?.key ?? crypto.randomUUID();
    const pending: StoredOperation = existing ?? {
      key,
      method: op.method,
      canonicalRoute: op.canonicalRoute,
      normalizedBody: op.normalizedBody,
      tripId,
      scope: ownerScope ? "organizer" : "legacy",
      ...(ownerScope && { organizerId: session?.user.id }),
    };
    if (existing && (!samePending(readPending(false), existing) ||
        (existing.scope === "organizer" && existing.organizerId !== session?.user.id))) return false;
    // ISSUE-021: claim the tab-wide slot before sending. Refuse if another
    // operation (a pending creation or another trip's mutation) owns it.
    const claim = probe ? { ok: true } as const : claimSlot(pending);
    if (!claim.ok) {
      if (claim.reason === "blocked") {
        setStorageBlocked(true);
        setMessage("Could not persist the pending operation; mutation blocked.");
      } else {
        setMessage("Another operation is unresolved in this tab. Resolve it before starting another.");
      }
      return false;
    }
    setRecoveryOffer(null);
    dispatch({ type: "mutation/start", operation: pending });

    try {
      let scope: "legacy" | "organizer" = pending.scope === "organizer" || (probe && session && !isLegacy) ? "organizer" : "legacy";
      // A missing snapshot cannot distinguish an expired legacy trip from an
      // owned trip. Probe both scopes when needed, without applying any work.
      const send = (scope: "legacy" | "organizer") => fetch(pending.canonicalRoute, {
        method: pending.method,
        headers: {
          ...(scope === "organizer" ? view.headers : legacyHeaders),
          "content-type": "application/json", "idempotency-key": key,
          ...(probe && { "X-GroupRide-Recovery": "probe" }),
          ...(pending.adopt && { "X-GroupRide-Recovery": "adopt" }),
        },
        signal: view.signal,
        body: JSON.stringify(pending.normalizedBody),
        cache: "no-store",
      });
      let res = await send(scope);
      if (probe && session && pending.scope !== "organizer" && view.active() && samePending(readPending(false), pending) &&
          (scope === "organizer" && res.status === 404 || scope === "legacy" && res.status === 401)) {
        scope = scope === "organizer" ? "legacy" : "organizer";
        res = await send(scope);
      }
      const body = (await res.json().catch(() => ({}))) as OperationResponse & {
        mutationVersion?: number;
        error?: { code?: string; currentVersion?: number };
      };
      if (!view.active() || !samePending(readPending(false), pending)) return false;
      if (res.status === 401 || body.error?.code === "SESSION_CHANGED") {
        if (pending.scope === "organizer") view.recheck();
      }
      // ISSUE-022: one receipt check for all outcomes. Resolve ONLY on a
      // receipt-backed terminal outcome for THIS key; clear storage only when
      // this key still owns the slot. A 503, unknown, metadata-free error
      // (incl. a bare 500 or a key-reuse 409), a mismatched-key 200, or a
      // network error retains the exact operation for same-key retry.
      if (isTerminalForKey(key, body)) {
        clearPendingIfOwner(key); // release only a slot this key still owns
        setRecoveryOffer(null);
        if (res.ok) {
          if (!existing && pending.scope === "organizer" && res.headers.get("idempotency-replayed") !== "true") view.renewActivity();
          dispatch({ type: "mutation/applied", key, mutationVersion: body.mutationVersion ?? 0 });
          if (pending.method === "PATCH" && pending.canonicalRoute === `/api/trips/${tripId}`) {
            setEditingTripVersion(null);
          }
        } else if (res.status === 409 && body.error?.code === "ALGORITHM_CHANGED") {
          dispatch({ type: "mutation/notApplied", key });
          setMessage("This preview is out of date. Click Preview to create a fresh preview, then review it before saving.");
        } else if (res.status === 409) {
          dispatch({ type: "mutation/conflict", key, currentVersion: body.error?.currentVersion ?? state.highestObservedVersion });
          setMessage("The trip changed. Review the refreshed state and resubmit.");
        } else {
          dispatch({ type: "mutation/notApplied", key, currentVersion: body.error?.currentVersion });
          setMessage(body.error?.code ? `Rejected: ${body.error.code}` : "Operation rejected.");
        }
        await refresh();
        return res.ok;
      } else {
        // Not finalized: keep the exact operation (same key).
        dispatch({ type: "mutation/unknown", key });
        if (probe && body.error?.code === "NO_RECEIPT") {
          setRecoveryOffer({ operation: pending, scope });
          if (scope === "organizer") await refresh();
        }
        setMessage(probe ? "No completed operation could be confirmed. The pending request remains saved." :
          "Outcome unknown. Retry the same operation.");
      }
    } catch {
      // Network error: retain the exact pending operation (same key).
      if (!view.active()) return false;
      dispatch({ type: "mutation/unknown", key });
      setMessage("Network error. Retry the same operation.");
    }
    return false;
  }

  async function retryPending(): Promise<void> {
    const expected = state.pendingOperation;
    if (!expected || !view?.active()) return;
    const op = readPending(false);
    if (!op || !samePending(op, expected)) {
      setMessage("The saved request is missing, unreadable or changed. Retry is blocked.");
      return;
    }
    // A separate tab can claim a legacy trip while this dashboard is paused.
    // Probe current authorization before any signed-in legacy retry.
    const probe = op.scope === "legacy-unbound" || (op.scope === "legacy" && !!session);
    const saved = await sendMutation(op, op, probe);
    if (saved && op.method === "PATCH" && op.canonicalRoute === editRoute &&
        (op.normalizedBody as { details?: unknown }).details) {
      setEditing(current => current === editing ? null : current);
    }
  }

  function applyEarlierChange() {
    const expected = state.pendingOperation;
    if (!view?.active() || !expected || !recoveryOffer ||
        (recoveryOffer.scope === "organizer" && !session)) return;
    const op = readPending(false);
    if (!op || !samePending(op, expected) || !samePending(op, recoveryOffer.operation)) {
      setMessage("The saved request is missing, unreadable or changed. Retry is blocked.");
      return;
    }
    if (!window.confirm("Apply the displayed earlier change using its original request key?")) return;
    if (!view.active()) return;
    if (recoveryOffer.scope === "legacy") {
      void sendMutation(op, op);
      return;
    }
    const bound = adoptPending(op, session!.user.id);
    if (!bound) { setMessage("Could not preserve the earlier request under this account."); return; }
    void sendMutation(bound, bound);
  }

  const inFlight = useRef<{ generation: number; controller: AbortController } | null>(null);
  useEffect(() => () => inFlight.current?.controller.abort(), []);
  useEffect(() => {
    const active = inFlight.current;
    if (active && active.generation !== state.previewGeneration) {
      active.controller.abort();
      inFlight.current = null;
    }
  }, [state.previewGeneration]);

  const preview = useCallback(async (request?: { path: "edit"; body: PlanEdit } | { path: "participants"; body: PlanParticipantChange | PlanParticipantSelection }
    | { path: "reopen"; body: { baseVersion: number } } | { path: "restore"; previewId: string }): Promise<void> => {
    if (!view?.active() || inFlight.current || state.pendingOperation) return;
    const generation = state.previewGeneration + 1;
    const controller = new AbortController();
    inFlight.current = { generation, controller };
    setMessage(null);
    setPlanEditError(undefined);
    setReopenError(undefined);
    const keepCurrent = !!request && request.path !== "restore" && !("exclusions" in request.body);
    dispatch({ type: "preview/start", keepCurrent });
    const signal = AbortSignal.any([controller.signal, view.signal, AbortSignal.timeout(12_000)]);

    function failed(message?: string, version?: number) {
      if (!view?.active()) return;
      if (request?.path === "restore" && !controller.signal.aborted) {
        setMessage("The previous preview is unavailable or out of date. Select Preview to generate a new plan.");
      } else if (request && request.path !== "restore" && !controller.signal.aborted) {
        if ("exclusions" in request.body || (version !== undefined && version !== request.body.baseVersion)) {
          setMessage(message ?? "Could not open the preview. Try again.");
        } else if (request.path !== "reopen") {
          setPlanEditError({
            previewId: request.body.previewId,
            participantId: request.path === "participants" ? request.body.participantId : undefined,
            message: message ?? "Could not update the preview. Try again.",
          });
        } else {
          setReopenError({ version: request.body.baseVersion, message: message ?? "Could not open the saved plan. Try again." });
        }
      }
      dispatch({ type: "preview/failed", generation, currentVersion: version, keepCurrent });
    }

    try {
      const restore = request?.path === "restore";
      const path = restore ? `preview?previewId=${encodeURIComponent(request.previewId)}` : request?.path ?? "preview";
      const res = await fetch(`/api/trips/${tripId}/match/${path}`, {
        method: restore ? "GET" : "POST", cache: "no-store", signal,
        headers: { ...(isLegacy ? legacyHeaders : view.headers), ...(request && !restore && { "Content-Type": "application/json" }) },
        ...(request && !restore && { body: JSON.stringify(request.body) }),
      });
      if (!view.active()) return;
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        if (!view.active()) return;
        if (!isLegacy && (res.status === 401 || body?.error?.code === "SESSION_CHANGED")) view.recheck();
        const version = body?.error?.currentVersion;
        const quota = observeGeoapifyPause(res, body?.error?.code);
        if (quota && !request && !controller.signal.aborted) setMessage(GEOAPIFY_QUOTA_MESSAGE);
        failed(quota ? GEOAPIFY_QUOTA_MESSAGE : typeof body?.error?.message === "string" ? body.error.message : undefined,
          Number.isSafeInteger(version) ? version : undefined);
        return;
      }
      const body = (await res.json()) as PreviewPayload;
      if (!view.active()) return;
      if (!isLegacy && !restore) view.renewActivity();
      dispatch({ type: "preview/received", generation,
        preview: request?.path === "participants" && "participantId" in request.body ? { ...body, participantChange: true } : body });
    } catch {
      failed();
    } finally {
      if (inFlight.current?.controller === controller) inFlight.current = null;
    }
  }, [view, state.pendingOperation, state.previewGeneration, tripId, isLegacy]);

  function rememberProfilePreview() {
    if (!session || !view?.active() || !previewDetail) return;
    // Keep only a reference on the departing entry. Never store the plan or roster.
    const profilePreview = { id: previewDetail.previewId, instance: session.instance };
    history.replaceState({ ...history.state, profilePreview }, "");
  }

  useEffect(() => {
    if (!snapshot || !view?.active()) return;
    const draft = history.state?.profilePreview;
    if (!draft) return;
    history.replaceState({ ...history.state, profilePreview: null }, "");
    if (draft.instance !== session?.instance || typeof draft.id !== "string" ||
        state.pendingOperation || state.previewGeneration !== 0) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void preview({ path: "restore", previewId: draft.id });
  }, [snapshot, view, session, state.pendingOperation, state.previewGeneration, preview]);

  function commit(): void {
    if (inFlight.current || !canCommit(state) || !state.preview) return;
    void sendMutation({
      method: "POST",
      canonicalRoute: `/api/trips/${tripId}/match/commit`,
      normalizedBody: { previewId: state.preview.previewId },
    });
  }

  function editPlan(previewId: string, passengerId: string, driverId: string | null): void {
    if (!snapshot) return;
    void preview({ path: "edit", body: { previewId, baseVersion: snapshot.version, passengerId, driverId } });
  }

  function clearSavedPlan(): void {
    if (snapshot?.status !== "assigned" || state.pendingOperation) return;
    if (!window.confirm("Clear the saved assignments? Drivers and passengers will stay registered.")) return;
    void sendMutation({
      method: "POST",
      canonicalRoute: `/api/trips/${tripId}/match/clear`,
      normalizedBody: { baseVersion: snapshot.version },
    });
  }

  async function saveTripDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!snapshot || editingTripVersion !== snapshot.detailsVersion || state.pendingOperation) return;
    const fields = new FormData(event.currentTarget);
    let normalizedBody: ReturnType<typeof normalizeTripDetails>;
    try {
      normalizedBody = normalizeTripDetails({
        baseDetailsVersion: editingTripVersion,
        name: fields.get("name"),
        departAt: fields.get("departAt"),
      });
    } catch {
      setMessage("Enter a trip name and a valid departure time.");
      return;
    }
    setMessage(null);
    await sendMutation({ method: "PATCH", canonicalRoute: `/api/trips/${tripId}`, normalizedBody });
  }

  function registerDriver(name: string, zoneId: string, seatCapacity: number): void {
    void sendMutation({
      method: "POST",
      canonicalRoute: `/api/trips/${tripId}/drivers`,
      normalizedBody: { name, zoneId, seatCapacity },
    });
  }

  function registerPassenger(name: string, zoneId: string): void {
    void sendMutation({
      method: "POST",
      canonicalRoute: `/api/trips/${tripId}/requests`,
      normalizedBody: { name, zoneId },
    });
  }

  function registerAddressDriver(name: string, token: string, seatCapacity: number, maxDetourMinutes: number): void {
    void sendMutation({
      method: "POST",
      canonicalRoute: `/api/trips/${tripId}/drivers`,
      normalizedBody: { name, startSelectionToken: token, seatCapacity, maxDetourMinutes },
    });
  }

  function registerAddressPassenger(name: string, token: string): void {
    void sendMutation({
      method: "POST",
      canonicalRoute: `/api/trips/${tripId}/requests`,
      normalizedBody: { name, pickupSelectionToken: token },
    });
  }

  const pending = state.pendingOperation;
  const activeDrivers = snapshot?.drivers.filter(driver => driver.active) ?? [];
  const activePassengers = snapshot?.requests.filter(passenger => passenger.active) ?? [];
  const commitEnabled = canCommit(state);
  const planEditingDisabled = !!pending || storageBlocked || state.previewStatus === "pending";
  const planExclusions = previewDetail ? previewDetail.exclusions : state.stagedExclusions;

  function generatePreview(): void {
    if (!snapshot) return;
    // A refreshed roster can retire someone who was toggled off earlier in the tab.
    const exclusions = {
      driverIds: activeDrivers.filter(d => state.stagedExclusions?.driverIds.includes(d.id)).map(d => d.id),
      passengerIds: activePassengers.filter(p => state.stagedExclusions?.passengerIds.includes(p.id)).map(p => p.id),
    };
    if (exclusions.driverIds.length || exclusions.passengerIds.length) {
      void preview({ path: "participants", body: { baseVersion: snapshot.version, exclusions } });
    } else void preview();
  }

  function participantRoute(participant: Driver | Passenger) {
    const collection = "seatCapacity" in participant ? "drivers" : "requests";
    return `/api/trips/${tripId}/${collection}/${participant.id}`;
  }

  function rosterRow(participant: Driver | Passenger) {
    if (!snapshot) return null;
    const driver = "seatCapacity" in participant;
    const label = driver ? "driver" : "passenger";
    const disabled = !!pending || storageBlocked;
    const isEditing = editRoute === participantRoute(participant);
    const location = participant.location?.label ?? participant.zoneId;
    const excluded = planExclusions?.[driver ? "driverIds" : "passengerIds"].includes(participant.id) ?? false;
    return (
      <li key={participant.id}>
        <div className="roster-row">
          <p className="roster-details">
            <strong>{participant.name}</strong>{" "}
            <span>
              ({location})
              {driver && ` seats ${participant.seatCapacity}`}
              {driver && participant.maxDetourMinutes !== null && ` · ${participant.maxDetourMinutes} min detour limit per passenger`}
            </span>
          </p>
          <div className="row-actions">
            <button type="button" role="switch" className="participation-switch" disabled={disabled}
              aria-label={`Include ${label} ${participant.name} in preview`} aria-checked={!excluded}
              aria-disabled={state.previewStatus === "pending" || undefined}
              onClick={() => {
                if (planEditingDisabled) return;
                const change: Pick<PlanParticipantChange, "role" | "participantId" | "excluded"> = {
                  role: label, participantId: participant.id, excluded: !excluded,
                };
                if (previewDetail) {
                  void preview({ path: "participants", body: { ...change, baseVersion: snapshot.version, previewId: previewDetail.previewId } });
                } else dispatch({ type: "participant/stage", ...change });
              }}>
              <span className="participation-track" aria-hidden="true" />
            </button>
            {!isEditing && (
              <button type="button" disabled={disabled} aria-label={`Edit ${label} ${participant.name}`} onClick={() => {
                setMessage(null);
                setEditing({ participant, baseVersion: snapshot.version });
              }}>
                Edit {label}
              </button>
            )}
            <button type="button" disabled={!!pending} onClick={() => void sendMutation({
              method: "PATCH",
              canonicalRoute: participantRoute(participant),
              normalizedBody: { baseVersion: snapshot.version, active: false },
            })}>
              {driver ? "Cancel" : "Withdraw"}
            </button>
          </div>
        </div>
        {planEditError?.participantId === participant.id && planEditError.previewId === previewDetail?.previewId && (
          <p role="alert">{planEditError.message}</p>
        )}
      </li>
    );
  }

  return (
    <LegacyTripSearch legacy={isLegacy}><main className="page dashboard" id="main-content" tabIndex={-1}>
      <OrganizerNav onViewProfile={rememberProfilePreview} />
      {snapshot && isLegacy && <section className="notice">
        <p>This trip is still managed through its private organizer link.</p>
        {session ? <button type="button" disabled={!!pending || storageBlocked} onClick={() => {
          if (window.confirm(`Permanently claim ${snapshot.name} for ${session.user.email}? The private link alone will no longer manage it.`)) {
            void sendMutation({ method: "POST", canonicalRoute: `/api/trips/${tripId}/claim`, normalizedBody: {} });
          }
        }}>Claim trip</button> : <button type="button" onClick={() => openSignIn(location.pathname)}>Sign in to claim this trip</button>}
        {pending && session && <a href={`/trips/${tripId}`} target="_blank" rel="noopener noreferrer">Open a separate tab to claim</a>}
      </section>}
      <header className="page-heading">
        <h1>{snapshot?.name ?? "Trip"}</h1>
        {snapshot ? (
          <p className="trip-context">
            {snapshot.locationMode === "zone" && <span>{snapshot.destinationLabel}</span>}
            <span>Departs <time dateTime={snapshot.departAt}>{departureFormat.format(new Date(snapshot.departAt))} UTC</time></span>
          </p>
        ) : null}
      </header>
      {snapshot && (editingTripVersion === null ? (
        <div><button type="button" disabled={!!pending || storageBlocked} onClick={() => {
          setMessage(null);
          setEditingTripVersion(snapshot.detailsVersion);
        }}>Edit trip details</button></div>
      ) : (
        <form key={editingTripVersion} className="card create-form" onSubmit={saveTripDetails}>
          <h2>Edit trip details</h2>
          <label>Trip name<input name="name" required defaultValue={snapshot.name} /></label>
          <DepartureFields initialDeparture={snapshot.departAt} />
          {editingTripVersion !== snapshot.detailsVersion && (
            <p role="status">Trip details changed in another session. Reload the details before editing again.</p>
          )}
          <div className="actions">
            {editingTripVersion === snapshot.detailsVersion ? (
              <button className="primary" type="submit" disabled={!!pending || storageBlocked}>Save trip details</button>
            ) : (
              <button type="button" disabled={!!pending} onClick={() => setEditingTripVersion(snapshot.detailsVersion)}>Reload trip details</button>
            )}
            <button type="button" disabled={!!pending} onClick={() => setEditingTripVersion(null)}>Cancel</button>
          </div>
        </form>
      ))}
      {snapshot?.expiresAt && (
        <p className="trip-context trip-expiry">
          <span>Trip data expires <time dateTime={snapshot.expiresAt}>{departureFormat.format(new Date(snapshot.expiresAt))} UTC</time></span>
          <button type="button" disabled={!!pending || storageBlocked} onClick={() => void sendMutation({
            method: "POST",
            canonicalRoute: `/api/trips/${tripId}/expiry`,
            normalizedBody: {},
          })}>Extend by 24 hours</button>
        </p>
      )}
      {storageBlocked ? <p role="alert">Session storage unavailable: mutations are blocked.</p> : null}
      {readError ? (
        <section className="notice">
          <p role="alert">Could not load the current trip.</p>
          <button onClick={() => void refresh()}>Retry load</button>
        </section>
      ) : null}
      {message ? <p role="status">{message}</p> : null}

      {pending?.method === "DELETE" ? (
        <p className="notice" role="status">Deletion is pending. <a href="/my-trips">Return to My Trips to retry</a>.</p>
      ) : pending ? (
        <section className="notice">
          <p role="status">Pending operation. Retry the last change before continuing.</p>
          <button onClick={retryPending}>Retry</button>
          {recoveryOffer?.operation.key === pending.key && <>
            <p>Earlier request: {pending.method} {pending.canonicalRoute.split("/").slice(4).join("/") || "trip details"}</p>
            <pre>{JSON.stringify(pending.normalizedBody, (key, value) =>
              key.endsWith("SelectionToken") ? "[previously selected address]" : value, 2)}</pre>
            <p>{recoveryOffer.scope === "organizer" ? "Apply under your current organizer account." : "Apply using the original private organizer link."}
              {" "}If the trip has expired, this will resolve the request as expired.</p>
            <button onClick={applyEarlierChange}>Apply earlier change</button>
          </>}
        </section>
      ) : null}

      {editing && editRoute && (
        <ParticipantEditForm
          key={editRoute}
          participant={editing.participant}
          currentParticipant={currentParticipant}
          tripId={tripId}
          disabled={!!pending || storageBlocked}
          currentVersion={snapshot?.version}
          baseVersion={editing.baseVersion}
          onReview={version => {
            setMessage(null);
            setEditing({ ...editing, baseVersion: version });
          }}
          onCancel={() => setEditing(null)}
          onSave={async details => {
            const saved = await sendMutation({
              method: "PATCH",
              canonicalRoute: editRoute,
              normalizedBody: { baseVersion: editing.baseVersion, details },
            });
            if (saved) setEditing(current => current === editing ? null : current);
          }}
        />
      )}

      {snapshot ? (
        <>
          <div className="trip-summary" data-testid="trip-status" data-version={snapshot.version}>
            <span className="trip-state" data-state={snapshot.status}>{tripStatusLabels[snapshot.status]}</span>
            <span>Matched: {snapshot.totals.matched}</span>
            <span>Seats available: {snapshot.totals.seatsAvailable}</span>
            <span>{snapshot.stopCharges
              ? `Sum of pickup-stop detours: ${formatSeconds(snapshot.totals.totalCost)}`
              : formatTotal(snapshot.costUnit, snapshot.totals.totalCost)}</span>
          </div>
          {snapshot.venue ? (
            <p data-testid="trip-venue">
              Venue: {snapshot.venue.label} — {snapshot.venue.detail}.{" "}
              {snapshot.venue.provider === "fixture"
                ? "Fixture data: fictional places and driving times."
                : null}{" "}
              <Attribution provider={snapshot.venue.provider} sources={[snapshot.venue.attribution]} />
            </p>
          ) : null}

          <InviteLink inviteId={snapshot.inviteId} />

          <section className="card registration">
            <h2>Register participants</h2>
            <div className="registration-grid">
              {snapshot.locationMode === "address" ? (
                <>
                  <AddressDriverForm tripId={tripId} disabled={!!pending} onSubmit={registerAddressDriver} />
                  <AddressPassengerForm tripId={tripId} disabled={!!pending} onSubmit={registerAddressPassenger} />
                </>
              ) : (
                <>
                  <RegisterDriverForm disabled={!!pending} onSubmit={registerDriver} />
                  <RegisterPassengerForm disabled={!!pending} onSubmit={registerPassenger} />
                </>
              )}
            </div>
          </section>

          <div className="roster-grid">
            {(activeDrivers.length > 0 || activePassengers.length > 0) && (
              <p className="plan-move-hint">
                {previewDetail ? "Switch participants on or off to rematch the preview." : "Use the switches to choose who’s included in the next preview."}
              </p>
            )}
            <section className="card roster roster-drivers" aria-labelledby="roster-drivers">
              <h2 id="roster-drivers">Drivers</h2>
              {activeDrivers.length === 0 ? <p className="empty-state">No active drivers.</p> : null}
              <ul>{activeDrivers.map(rosterRow)}</ul>
            </section>

            <section className="card roster roster-passengers" aria-labelledby="roster-passengers">
              <h2 id="roster-passengers">Passengers</h2>
              {activePassengers.length === 0 ? <p className="empty-state">No active passengers.</p> : null}
              <ul>{activePassengers.map(rosterRow)}</ul>
            </section>

          </div>

          <section className="card matching">
            <h2>Matching</h2>
            <div className="row-actions">
              <button type="button" disabled={!!pending || state.previewStatus === "pending"} onClick={generatePreview}>
                {state.previewStatus === "retry" ? "Retry preview" : "Preview"}
              </button>
              <button type="button" className="primary" disabled={!commitEnabled} onClick={commit}>
                Save plan
              </button>
              {previewDetail && (
                <button type="button" onClick={() => dispatch({ type: "preview/discard" })}>Discard preview</button>
              )}
            </div>
            {previewDetail ? (
              <div data-testid="preview-ready" data-version={previewDetail.baseVersion}>
                <p role="status" tabIndex={-1} ref={previewStatusRef}>
                  {state.previewStatus === "pending" ? "Updating preview…" : previewDetail.reopened
                    ? "Saved arrangement ready to edit." : previewDetail.manual ? "Edited preview ready. Save plan to apply it." : "Preview ready to review."}
                </p>
                <p>
                  {previewDetail.reopened ? "Saved arrangement" : previewDetail.manual ? "Edited plan" : "Optimal"}: {previewDetail.optimal.matchedCount} matched,{" "}
                  {previewDetail.costUnit === "detour_seconds"
                    ? `sum of pickup-stop detours ${formatSeconds(previewDetail.optimal.totalCost)}`
                    : `cost ${previewDetail.optimal.totalCost}`}
                  {!previewDetail.manual && !previewDetail.reopened && <>
                    . Greedy: {previewDetail.greedy.matchedCount} matched,{" "}
                    {previewDetail.costUnit === "detour_seconds"
                      ? formatSeconds(previewDetail.greedy.totalCost)
                      : `cost ${previewDetail.greedy.totalCost}`}
                  </>}
                  .
                </p>
                {previewDetail.costUnit === "detour_seconds" ? (
                  <EstimateDetails snapshot={snapshot} />
                ) : null}
                <PlanCards key={previewDetail.previewId} assignments={previewDetail.optimal.assignments}
                  stopCharges={previewDetail.optimal.charges} drivers={activeDrivers} passengers={activePassengers}
                  exclusions={previewDetail.exclusions}
                  unit={previewDetail.costUnit ?? snapshot.costUnit} disabled={planEditingDisabled}
                  error={planEditError?.previewId === previewDetail.previewId && !planEditError.participantId ? planEditError.message : undefined}
                  onEdit={(passengerId, driverId) => editPlan(previewDetail.previewId, passengerId, driverId)} />
              </div>
            ) : (
              <p role="status" data-testid="preview-none">
                {state.previewStatus === "pending"
                  ? snapshot.locationMode === "address" ? "Estimating pickup times…" : "Computing assignments…"
                  : state.previewStatus === "retry" ? "Preview unavailable. Retry to review a plan." : "No current preview. Preview to review a plan, then save."}
              </p>
            )}
          </section>

          {snapshot.status === "assigned" ? (
            <section className="card saved-plan">
              <div className="plan-heading">
                <h2>Saved plan</h2>
                <div className="row-actions">
                  <button type="button" disabled={planEditingDisabled}
                    onClick={() => void preview({ path: "reopen", body: { baseVersion: snapshot.version } })}>Edit saved plan</button>
                  <button type="button" disabled={!!pending || storageBlocked} onClick={clearSavedPlan}>Clear plan</button>
                </div>
              </div>
              <p className="plan-origin" data-testid="saved-plan-origin">
                {snapshot.planManuallyEdited ? "Manually edited" : "Automatically generated"}
              </p>
              {reopenError?.version === snapshot.version && <p role="alert">{reopenError.message}</p>}
              {snapshot.locationMode === "address" && <EstimateDetails snapshot={snapshot} saved />}
              <PlanCards saved
                assignments={snapshot.assignments.map(({ requestId, driverId, pickupCost }) =>
                  ({ passengerId: requestId, driverId, cost: pickupCost }))}
                stopCharges={snapshot.stopCharges} drivers={activeDrivers} passengers={activePassengers}
                unit={snapshot.costUnit} exclusions={snapshot.planExclusions} />
            </section>
          ) : null}
        </>
      ) : (
        <p role="status" className="empty-state">{readError ? "Trip unavailable." : "Loading current trip…"}</p>
      )}
    </main></LegacyTripSearch>
  );
}

function ZoneOptions() {
  return ["north", "east", "south", "west"].map(zone => (
    <option key={zone} value={zone}>{zone}</option>
  ));
}

function ParticipantEditForm({
  participant, currentParticipant, tripId, disabled, currentVersion, baseVersion, onReview, onCancel, onSave,
}: {
  participant: Driver | Passenger;
  currentParticipant?: Driver | Passenger;
  tripId: string;
  disabled: boolean;
  currentVersion?: number;
  baseVersion: number;
  onReview: (version: number) => void;
  onCancel: () => void;
  onSave: (details: Record<string, string | number>) => Promise<void>;
}) {
  const [changeAddress, setChangeAddress] = useState(false);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [error, setError] = useState<string | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  useEffect(() => nameInput.current?.focus(), []);
  const driver = "seatCapacity" in participant;
  const label = driver ? "driver" : "passenger";
  const address = participant.location;
  const changed = currentVersion !== undefined && currentVersion !== baseVersion;
  const canSave = !disabled && !changed && currentParticipant?.active && (!changeAddress || !!selection);
  return (
    <form className="participant-edit" aria-label={`Edit ${label} details`} onSubmit={event => {
      event.preventDefault();
      if (!canSave) return;
      const fields = new FormData(event.currentTarget);
      const checked = validateName(String(fields.get("name") ?? ""));
      if (!checked.ok) {
        setError(checked.reason);
        return;
      }
      const details: Record<string, string | number> = { name: checked.value };
      if (driver) {
        details.seatCapacity = Number(fields.get("seats"));
        if (address) details.maxDetourMinutes = Number(fields.get("detour"));
      }
      if (!address) details.zoneId = String(fields.get("zone"));
      if (changeAddress && selection) {
        details[driver ? "startSelectionToken" : "pickupSelectionToken"] = selection.token;
      }
      setError(null);
      void onSave(details);
    }}>
      <h2>Edit {label} {participant.name}</h2>
      {currentVersion !== undefined && (!currentParticipant?.active ? (
        <p role="status">This participant is no longer active. Your draft is still here.</p>
      ) : changed && (
        <section className="notice">
          <p role="status">The trip changed while you were editing. Review the current details before saving your draft.</p>
          <p>
            Current registration for {currentParticipant.name} at {currentParticipant.location?.detail ?? currentParticipant.zoneId}
            {"seatCapacity" in currentParticipant && ` · ${currentParticipant.seatCapacity} seats`}
            {"seatCapacity" in currentParticipant && currentParticipant.maxDetourMinutes !== null &&
              ` · ${currentParticipant.maxDetourMinutes} min detour limit per passenger`}
          </p>
          <button type="button" disabled={disabled} onClick={() => onReview(currentVersion)}>Keep draft</button>
        </section>
      ))}
      <label>Name<input ref={nameInput} name="name" defaultValue={participant.name} required disabled={disabled} /></label>
      {address ? (
        <>
          <p>Current address: {currentParticipant?.location?.detail ?? address.detail}</p>
          <label className="checkbox-label">
            <input type="checkbox" checked={changeAddress} disabled={disabled} onChange={event => {
              setChangeAddress(event.target.checked);
              setSelection(null);
            }} />
            Change address
          </label>
          {changeAddress && (
            <LocationPicker
              label={driver ? "New driver start address" : "New passenger pickup address"}
              purpose={driver ? "driver_start" : "pickup"} tripId={tripId} disabled={disabled} onSelect={setSelection} />
          )}
        </>
      ) : (
        <label>Pickup zone
          <select name="zone" defaultValue={participant.zoneId ?? ""} disabled={disabled} required><ZoneOptions /></select>
        </label>
      )}
      {driver && (
        <label>Seats available
          <input name="seats" type="number" min={LIMITS.seatMin} max={LIMITS.seatMax}
            defaultValue={participant.seatCapacity} disabled={disabled} required />
        </label>
      )}
      {driver && address && (
        <label>Detour limit per passenger (minutes)
          <input name="detour" type="number" min={LIMITS.detourMinutesMin} max={LIMITS.detourMinutesMax}
            defaultValue={participant.maxDetourMinutes ?? undefined} disabled={disabled} required />
        </label>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="row-actions">
        <button type="submit" disabled={!canSave}>Save changes</button>
        <button type="button" onClick={onCancel} disabled={disabled}>Cancel edit</button>
      </div>
    </form>
  );
}

function RegisterDriverForm({
  disabled,
  onSubmit,
}: {
  disabled: boolean;
  onSubmit: (name: string, zoneId: string, seatCapacity: number) => void;
}) {
  const [name, setName] = useState("");
  const [zoneId, setZoneId] = useState("north");
  const [seatCapacity, setSeatCapacity] = useState(1);
  const [fieldError, setFieldError] = useState<string | null>(null);
  return (
    <form
      data-testid="driver-form"
      onSubmit={(e) => {
        e.preventDefault();
        // ISSUE-022: validate with the shared label rules before claiming the
        // slot; a blank or over-length name is rejected here and never sent.
        const check = validateName(name);
        if (!check.ok) {
          setFieldError(check.reason);
          return;
        }
        setFieldError(null);
        onSubmit(check.value, zoneId, seatCapacity);
        setName("");
      }}
    >
      <h3>Driver</h3>
      <label>Name<input aria-label="driver name" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label>Pickup zone<select aria-label="driver zone" value={zoneId} onChange={(e) => setZoneId(e.target.value)}>
        <ZoneOptions />
      </select></label>
      <label>Seats available<input
        aria-label="driver seats"
        type="number"
        min={0}
        max={8}
        value={seatCapacity}
        onChange={(e) => setSeatCapacity(Number(e.target.value))}
      /></label>
      <button type="submit" disabled={disabled}>Add driver</button>
      {fieldError ? <span role="alert">{fieldError}</span> : null}
    </form>
  );
}

function RegisterPassengerForm({
  disabled,
  onSubmit,
}: {
  disabled: boolean;
  onSubmit: (name: string, zoneId: string) => void;
}) {
  const [name, setName] = useState("");
  const [zoneId, setZoneId] = useState("north");
  const [fieldError, setFieldError] = useState<string | null>(null);
  return (
    <form
      data-testid="passenger-form"
      onSubmit={(e) => {
        e.preventDefault();
        const check = validateName(name);
        if (!check.ok) {
          setFieldError(check.reason);
          return;
        }
        setFieldError(null);
        onSubmit(check.value, zoneId);
        setName("");
      }}
    >
      <h3>Passenger</h3>
      <label>Name<input aria-label="passenger name" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label>Pickup zone<select aria-label="passenger zone" value={zoneId} onChange={(e) => setZoneId(e.target.value)}>
        <ZoneOptions />
      </select></label>
      <button type="submit" disabled={disabled}>Add passenger</button>
      {fieldError ? <span role="alert">{fieldError}</span> : null}
    </form>
  );
}

function AddressDriverForm({
  tripId,
  disabled,
  onSubmit,
}: {
  tripId: string;
  disabled: boolean;
  onSubmit: (name: string, token: string, seatCapacity: number, maxDetourMinutes: number) => void;
}) {
  const [name, setName] = useState("");
  const [start, setStart] = useState<Selection | null>(null);
  const [seatCapacity, setSeatCapacity] = useState(1);
  // Proposed default: 15 minutes, editable at registration, 0-120 inclusive.
  const [maxDetour, setMaxDetour] = useState(15);
  const [resetSignal, setResetSignal] = useState(0);
  const [fieldError, setFieldError] = useState<string | null>(null);
  return (
    <form
      data-testid="driver-form"
      onSubmit={(e) => {
        e.preventDefault();
        const check = validateName(name);
        if (!check.ok) {
          setFieldError(check.reason);
          return;
        }
        if (!start) {
          setFieldError("Search for the starting address and select one of the suggestions.");
          return;
        }
        if (!Number.isInteger(maxDetour) || maxDetour < 0 || maxDetour > 120) {
          setFieldError("The per-passenger detour limit is a whole number of minutes from 0 to 120.");
          return;
        }
        setFieldError(null);
        onSubmit(check.value, start.token, seatCapacity, maxDetour);
        setName("");
        setStart(null);
        setResetSignal((n) => n + 1);
      }}
    >
      <h3>Driver</h3>
      <label>Name<input aria-label="driver name" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <LocationPicker
        label="Driver start address"
        purpose="driver_start"
        tripId={tripId}
        disabled={disabled}
        onSelect={setStart}
        resetSignal={resetSignal}
      />
      <label>Seats available<input
        aria-label="driver seats"
        type="number"
        min={0}
        max={8}
        value={seatCapacity}
        onChange={(e) => setSeatCapacity(Number(e.target.value))}
      /></label>
      <label>Detour limit per passenger (minutes)<input
        type="number"
        min={0}
        max={120}
        value={maxDetour}
        onChange={(e) => setMaxDetour(Number(e.target.value))}
      /></label>
      <button type="submit" disabled={disabled || !start}>Add driver</button>
      {fieldError ? <span role="alert">{fieldError}</span> : null}
    </form>
  );
}

function AddressPassengerForm({
  tripId,
  disabled,
  onSubmit,
}: {
  tripId: string;
  disabled: boolean;
  onSubmit: (name: string, token: string) => void;
}) {
  const [name, setName] = useState("");
  const [pickup, setPickup] = useState<Selection | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [fieldError, setFieldError] = useState<string | null>(null);
  return (
    <form
      data-testid="passenger-form"
      onSubmit={(e) => {
        e.preventDefault();
        const check = validateName(name);
        if (!check.ok) {
          setFieldError(check.reason);
          return;
        }
        if (!pickup) {
          setFieldError("Search for the pickup address and select one of the suggestions.");
          return;
        }
        setFieldError(null);
        onSubmit(check.value, pickup.token);
        setName("");
        setPickup(null);
        setResetSignal((n) => n + 1);
      }}
    >
      <h3>Passenger</h3>
      <label>Name<input aria-label="passenger name" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <LocationPicker
        label="Passenger pickup address"
        purpose="pickup"
        tripId={tripId}
        disabled={disabled}
        onSelect={setPickup}
        resetSignal={resetSignal}
      />
      <button type="submit" disabled={disabled || !pickup}>Add passenger</button>
      {fieldError ? <span role="alert">{fieldError}</span> : null}
    </form>
  );
}
