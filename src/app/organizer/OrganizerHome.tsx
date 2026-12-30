"use client";

// Organizer navigation uses document loads so private component state cannot survive a route change.

import type { TripCreationMode } from "../../deployment/config.ts";
import { useCallback, useEffect, useRef, useState } from "react";
import { CreateTrip } from "../CreateTrip.tsx";
import { OrganizerNav, SessionView, useOrganizerView } from "./SessionView.tsx";
import { openSignIn } from "./browser.ts";
import {
  claimSlot, clearPendingIfOwner, isTerminalForKey, readPending, samePending, type StoredOperation,
} from "../trips/pendingStore.ts";

interface TripSummary {
  id: string;
  name: string;
  destinationLabel: string;
  departAt: string;
  expiresAt: string | null;
  status: "open" | "assigned" | "needs_rematch";
  driverCount: number;
  passengerCount: number;
}

const statusText = { open: "Open for registration", assigned: "Plan saved", needs_rematch: "Needs a new plan" };

const tripTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function TripList({ creationMode }: { creationMode: TripCreationMode }) {
  const view = useOrganizerView();
  const [trips, setTrips] = useState<TripSummary[]>([]);
  const [more, setMore] = useState(false);
  const [pages, setPages] = useState(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const loading = useRef(false);
  const load = useCallback(async (pageCount: number, deliberate: boolean) => {
    if (view?.state.kind !== "signed-in" || !view.active() || loading.current) return;
    loading.current = true;
    setBusy(true);
    setError("");
    try {
      // Departures can move across the previous cursor in either direction.
      // Publish the refreshed pages together so a failed read keeps the old list.
      const rows = new Map<string, TripSummary>();
      let after: string | null = null;
      for (let index = 0; index < pageCount; index++) {
        const response = await fetch("/api/trips" + (after ? "?cursor=" + encodeURIComponent(after) : ""), {
          headers: view.headers, cache: "no-store", signal: view.signal,
        });
        if (response.status === 401 || response.status === 409) {
          if (view.active()) view.recheck();
          return;
        }
        if (!response.ok) throw new Error("Could not load your trips.");
        const result = await response.json() as { trips: TripSummary[]; nextCursor: string | null };
        if (!view.active()) return;
        for (const trip of result.trips) rows.set(trip.id, trip);
        after = result.nextCursor;
        if (!after) break;
      }
      setTrips([...rows.values()].sort((a, b) =>
        Date.parse(a.departAt) - Date.parse(b.departAt) || a.id.localeCompare(b.id)));
      setPages(pageCount);
      setMore(after !== null);
      setReady(true);
      if (deliberate) view.renewActivity();
    } catch {
      if (view.active()) setError("Could not load your trips. Try again.");
    } finally { loading.current = false; setBusy(false); }
  }, [view]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(1, view?.beginNavigation() ?? false);
  }, [load, view]);

  const [creating, setCreating] = useState(false);
  const [slot, setSlot] = useState(readPending);
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);
  if (view?.state.kind !== "signed-in") return null;
  const organizerId = view.state.session.user.id;
  const pending = slot?.scope === "organizer" && slot.organizerId === organizerId ? slot : null;
  const deletion = pending?.method === "DELETE" ? pending : null;

  async function remove(op: StoredOperation, retry: boolean) {
    if (!view?.active() || busy || deleting || op.organizerId !== organizerId) return;
    const name = trips.find(trip => trip.id === op.tripId)?.name;
    const target = name ? `“${name}”` : `trip ${op.tripId}`;
    if (!window.confirm(`Delete ${target}? Everyone will lose access to the roster and plan. Invite links will stop working. This cannot be undone.`)) return;
    if (!view.active()) return;
    if (!retry && !claimSlot(op).ok) {
      setDeleteError("Could not save this deletion. Check browser storage and finish any pending request first.");
      return;
    }
    if (!samePending(readPending(false), op)) {
      setDeleteError("The saved request is missing, unreadable or changed. Retry is blocked.");
      return;
    }
    setSlot(op);
    setDeleting(true);
    setDeleteError("");
    try {
      const response = await fetch(op.canonicalRoute, {
        method: op.method, cache: "no-store", signal: view.signal,
        headers: { ...view.headers, "Idempotency-Key": op.key },
      });
      const result = await response.json();
      if (!view.active()) return;
      if (!samePending(readPending(false), op)) {
        setDeleteError("The saved request changed. Reload to check your trips.");
        return;
      }
      if (response.status === 401 || result.error?.code === "SESSION_CHANGED") {
        view.recheck();
        return;
      }
      if (!isTerminalForKey(op.key, result)) throw new Error();
      clearPendingIfOwner(op.key);
      setSlot(null);
      if (result.operation.outcome === "not_applied") {
        setDeleteError(result.error?.message ?? "Could not delete this trip.");
        return;
      }
      setTrips(previous => previous.filter(trip => trip.id !== op.tripId));
      if (!retry && response.ok && response.headers.get("idempotency-replayed") !== "true") view.renewActivity();
    } catch {
      if (view.active()) setDeleteError("Deletion could not be confirmed.");
    } finally { setDeleting(false); }
  }

  return <main className="page trips-home" id="main-content" tabIndex={-1}>
    <header className="page-heading home-heading">
      <h1>My Trips</h1>
      <OrganizerNav page="home" />
    </header>
    <div className="home-heading">
      <h2>Active trips</h2>
      <button type="button" className="primary" aria-haspopup="dialog" disabled={deleting} onClick={() => setCreating(true)}>
        {pending?.canonicalRoute === "/api/trips" ? "Resume creation" : "Create trip"}
      </button>
    </div>
    {creating && <CreateTrip creationMode={creationMode} onDismiss={() => {
      setCreating(false);
      setSlot(readPending());
    }} />}
    {deleteError && <p role="alert">{deleteError}</p>}
    {deletion && <div className="notice">
      <p role="status">{deleting ? "Deleting trip…" : "A trip deletion is pending."}</p>
      {!deleting && <button disabled={busy} onClick={() => void remove(deletion, true)}>Retry deletion</button>}
    </div>}
    {!ready && !error && <p role="status">Loading trips…</p>}
    {ready && !trips.length && !more && <p className="card empty-trips">You have no active trips.</p>}
    {trips.length > 0 && <ul className="home-list">
      {trips.map(trip => <li key={trip.id} className="card trip-row">
        <div>
          <span className="trip-state">{statusText[trip.status]}</span>
          <h3>{trip.name}</h3>
          <p>{trip.destinationLabel} · <time dateTime={trip.departAt}>{tripTime.format(new Date(trip.departAt))}</time></p>
          <p>Drivers {trip.driverCount} · Passengers {trip.passengerCount}</p>
          {trip.expiresAt && <small>Expires <time dateTime={trip.expiresAt}>{tripTime.format(new Date(trip.expiresAt))}</time></small>}
        </div>
        <div className="trip-actions">
          <a href={`/trips/${trip.id}`} aria-label={`Manage ${trip.name}`}>Manage</a>
          <button disabled={busy || deleting || !!deletion} aria-label={`Delete ${trip.name}`}
            onClick={() => void remove({
              method: "DELETE", scope: "organizer", organizerId, key: crypto.randomUUID(),
              canonicalRoute: "/api/trips/" + trip.id, tripId: trip.id, normalizedBody: {},
            }, false)}>Delete</button>
        </div>
      </li>)}
    </ul>}
    {error && <p role="alert">{error}</p>}
    {(more || error) && <button disabled={busy || deleting} onClick={() => void load(pages + 1, !error)}>
      {error ? "Retry loading trips" : "Load more trips"}
    </button>}
  </main>;
}

function Landing({ tripsPage = false }: { tripsPage?: boolean }) {
  const [slot] = useState(readPending);
  return <main className="page create-page landing" id="main-content" tabIndex={-1}>
    <div className="page-heading">
      <h1>Plan your next carpool.</h1>
      <p>Create a trip, share one invite link, and match passengers with drivers.</p>
      <button className="primary" onClick={() => openSignIn("/my-trips")}>
        {tripsPage ? "Sign in to see your trips" : "Sign in to get started"}
      </button>
      <p>New here? Signing in with your email creates your account.</p>
      {slot?.canonicalRoute === "/api/trips" && slot.scope !== "organizer" && <p><a href="/create">Check earlier creation</a></p>}
    </div>
    <div className="trip-hero" aria-hidden="true" />
  </main>;
}

function HomeContent({ tripsPage, creationMode }: { tripsPage: boolean; creationMode: TripCreationMode }) {
  const view = useOrganizerView();
  return view?.state.kind === "signed-in" ? <TripList creationMode={creationMode} /> : <Landing tripsPage={tripsPage} />;
}

export function OrganizerHome({ tripsPage = false, creationMode }: { tripsPage?: boolean; creationMode: TripCreationMode }) {
  return <SessionView><HomeContent tripsPage={tripsPage} creationMode={creationMode} /></SessionView>;
}
