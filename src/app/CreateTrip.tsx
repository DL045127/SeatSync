"use client";

import type { TripCreationMode } from "../deployment/config.ts";
import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { DepartureFields } from "./trips/DepartureFields.tsx";
import { normalizeCreateTrip, type NormalizedCreateTrip } from "../contracts/index.ts";
import { LocationPicker, type Selection } from "./locations/LocationPicker.tsx";
import { useOrganizerView } from "./organizer/SessionView.tsx";
import { legacyHeaders, navigateAfterMutation, openSignIn } from "./organizer/browser.ts";
import {
  adoptPending, claimSlot, clearPendingIfOwner, isTerminalForKey, readPending, samePending, storageWritable,
  type OperationResponse, type StoredOperation,
} from "./trips/pendingStore.ts";

export function CreateTrip({ creationMode, onDismiss }: { creationMode: TripCreationMode; onDismiss?: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  function dismiss() {
    if (busy) return;
    if (onDismiss) onDismiss();
    else location.replace("/my-trips");
  }

  const view = useOrganizerView();
  const session = view?.state.kind === "signed-in" ? view.state.session : null;
  const [name, setName] = useState("");
  const [destinationLabel, setDestinationLabel] = useState("");
  const [mode, setMode] = useState<"zone" | "address">(creationMode === "address" ? "address" : "zone");
  const [addressCreationDisabled, setAddressCreationDisabled] = useState(false);
  const showTripType = creationMode === "choice" && !addressCreationDisabled;
  const [venue, setVenue] = useState<Selection | null>(null);
  const [pickerReset, setPickerReset] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [storageBlocked, setStorageBlocked] = useState(() => !storageWritable());
  const [slot, setSlot] = useState(readPending);
  const [canAdopt, setCanAdopt] = useState(false);
  const pending = slot?.canonicalRoute === "/api/trips" &&
    (slot.scope !== "organizer" || slot.organizerId === session?.user.id) ? slot : null;
  const occupied = !!slot && !pending;

  async function send(op: StoredOperation, probe = false, deliberate = false) {
    if (!view?.active() || (op.scope === "organizer" && op.organizerId !== session?.user.id)) return;
    if (!samePending(readPending(false), op)) {
      setError("The saved request is missing, unreadable or changed. Retry is blocked.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(op.canonicalRoute, {
        method: op.method, cache: "no-store", signal: view.signal,
        headers: {
          ...(op.scope === "organizer" || session ? view.headers : legacyHeaders),
          "Content-Type": "application/json", "Idempotency-Key": op.key,
          ...(probe && { "X-GroupRide-Recovery": "probe" }),
          ...(op.adopt && { "X-GroupRide-Recovery": "adopt" }),
        },
        body: JSON.stringify(op.normalizedBody),
      });
      const result = await response.json().catch(() => ({})) as OperationResponse & {
        id?: string; receiptRedacted?: boolean; error?: { code?: string; message?: string };
      };
      if (!view.active() || !samePending(readPending(false), op)) return;
      if (session && (response.status === 401 || result.error?.code === "SESSION_CHANGED")) {
        view.recheck();
        return;
      }
      if (isTerminalForKey(op.key, result)) {
        if (deliberate && response.ok && response.headers.get("idempotency-replayed") !== "true") view.renewActivity();
        clearPendingIfOwner(op.key);
        setSlot(null);
        if (response.ok && result.id) { navigateAfterMutation(`/trips/${result.id}`, !!onDismiss); return; }
        setError(result.receiptRedacted ? "The earlier request was finalized. Its original response is unavailable." :
          result.error?.message ?? "Creation rejected.");
        if (result.error?.code === "LOCATION_SELECTION_INVALID") {
          setVenue(null);
          setPickerReset(value => value + 1);
        }
        if (creationMode === "choice" && result.error?.code === "ADDRESS_CREATION_DISABLED") {
          setAddressCreationDisabled(true);
          setMode("zone");
          setVenue(null);
        }
      } else {
        setCanAdopt(probe && result.error?.code === "NO_RECEIPT");
        setError(result.error?.code === "TRAFFIC_LIMIT" ? "Too many requests. Wait and retry the saved creation." :
          probe ? "The earlier creation could not be recovered. Its pending request is still saved." :
            "Outcome unknown. Retry the same creation.");
      }
    } catch {
      if (view.active()) setError("Network error. Check the pending creation again.");
    } finally { setBusy(false); }
  }

  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!view?.active() || !session || storageBlocked || busy) return;
    const departAt = new FormData(e.currentTarget).get("departAt");
    if (typeof departAt !== "string" || !departAt) return;

    // ISSUE-022: run the SHARED create-trip normalizer before claiming the slot
    // so an impossible date (2026-02-30), an over-length label, or any other
    // contract violation is caught here — the same rules the server applies —
    // and never reaches storage or the network. The stored body is canonical.
    let normalizedBody: NormalizedCreateTrip;
    try {
      if (mode === "address") {
        if (!venue) {
          setError("Search for the venue and select one of the suggestions.");
          return;
        }
        normalizedBody = normalizeCreateTrip({
          name,
          departAt,
          locationMode: "address",
          venueSelectionToken: venue.token,
        });
      } else {
        normalizedBody = normalizeCreateTrip({ name, destinationLabel, departAt });
      }
    } catch {
      setError(
        mode === "address"
          ? "Check the trip name and departure."
          : "Check the trip name, destination, and departure.",
      );
      return;
    }
    const op: StoredOperation = {
      key: crypto.randomUUID(),
      method: "POST",
      canonicalRoute: "/api/trips",
      normalizedBody,
      tripId: null,
      scope: "organizer", organizerId: session.user.id,
    };

    const claim = claimSlot(op);
    if (!claim.ok) {
      setStorageBlocked(claim.reason === "blocked");
      setSlot(readPending());
      setError("Could not reserve the pending operation slot.");
      return;
    }
    setSlot(op);
    await send(op, false, true);
  }

  function adopt(op: StoredOperation) {
    if (!session || !view?.active() || !window.confirm("Create the previously requested trip under this organizer account?")) return;
    const bound = adoptPending(op, session.user.id);
    if (!bound) { setError("Could not preserve the pending request under this account."); return; }
    setSlot(bound);
    void send(bound);
  }

  return <dialog ref={dialog} className="create-dialog" aria-labelledby="create-title"
    onCancel={event => { event.preventDefault(); dismiss(); }}>
    <div className="create-content">
      <header>
        <h2 id="create-title">Create a trip</h2>
        <button type="button" className="nav-icon" aria-label="Close" disabled={busy} onClick={dismiss}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
        </button>
      </header>
      {!session && <p><button onClick={() => openSignIn("/create")}>Sign in to create a trip</button></p>}
      {storageBlocked && <p role="alert">Session storage is unavailable or contains an unreadable operation. Creation is blocked.</p>}
      {occupied && <p role="status">Another operation is unresolved in this tab.</p>}
      {pending && <section className="notice">
        <p role="status">An unresolved creation exists in this tab.</p>
        <button disabled={busy} onClick={() => void send(pending, pending.scope !== "organizer")}>
          {pending.scope === "organizer" ? "Retry creation" : "Check earlier creation"}
        </button>
        {session && canAdopt && pending.scope !== "organizer" && <button disabled={busy} onClick={() => adopt(pending)}>
          Create under this account
        </button>}
      </section>}
      {error && <p role="alert">{error}</p>}
      {session && (
        <form className="create-form" onSubmit={create}>
          <label>
            Trip name
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Saturday volunteer day" required maxLength={80} />
          </label>
          {showTripType && (
            <>
              <label>
                Trip type
                <select
                  value={mode}
                  aria-describedby="trip-type-hint"
                  onChange={(e) => {
                    setMode(e.target.value === "address" ? "address" : "zone");
                    // Leaving or entering address mode discards the venue: the field is
                    // rebuilt blank, so the parent must not keep a token for it (ISSUE-056).
                    setVenue(null);
                    setPickerReset((n) => n + 1);
                  }}
                  disabled={busy}
                >
                  <option value="zone">Zones</option>
                  <option value="address">Addresses</option>
                </select>
              </label>
              <p id="trip-type-hint" className="field-hint">
                {mode === "zone" ? "Use shared pickup zones for drivers and passengers." : "Search for a venue and use street addresses for pickups."}
              </p>
            </>
          )}
          {mode === "zone" ? (
            <label>
              Destination
              <input
                value={destinationLabel}
                onChange={(e) => setDestinationLabel(e.target.value)}
                placeholder="e.g. Riverside Park"
                required
                maxLength={120}
              />
            </label>
          ) : (
            <LocationPicker
              label="Venue"
              purpose="venue"
              disabled={busy}
              onSelect={setVenue}
              resetSignal={pickerReset}
            />
          )}
          <DepartureFields />
          <button
            type="submit"
            disabled={busy || !session || storageBlocked || !!pending || occupied || (mode === "address" && !venue)}
          >
            {busy ? "Creating…" : "Create trip"} <span aria-hidden="true">→</span>
          </button>
        </form>

      )}
    </div>
  </dialog>;
}
