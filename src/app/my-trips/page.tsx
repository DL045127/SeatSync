"use client";

// Organizer navigation uses document loads so private component state cannot survive a route change.
/* eslint-disable @next/next/no-html-link-for-pages */

import { useCallback, useEffect, useRef, useState } from "react";
import { OrganizerNav, SessionView, useOrganizerView } from "../organizer/SessionView.tsx";
import { openSignIn } from "../organizer/browser.ts";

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

function TripList() {
  const view = useOrganizerView();
  const [trips, setTrips] = useState<TripSummary[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const loading = useRef(false);
  const load = useCallback(async (after?: string, deliberate = false) => {
    if (view?.state.kind !== "signed-in" || !view.active() || loading.current) return;
    loading.current = true;
    setBusy(true);
    setError("");
    try {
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
      setTrips(previous => after ? [...previous, ...result.trips] : result.trips);
      setCursor(result.nextCursor);
      setReady(true);
      if (deliberate) view.renewActivity();
    } catch {
      if (view.active()) setError("Could not load your trips. Try again.");
    } finally { loading.current = false; setBusy(false); }
  }, [view]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(undefined, view?.beginNavigation() ?? false);
  }, [load, view]);

  return <main className="page" id="main-content" tabIndex={-1}>
    <header className="page-heading"><h1>My Trips</h1><OrganizerNav /></header>
    {view?.state.kind === "signed-out" ? <button onClick={() => openSignIn("/my-trips")}>Sign in to see your trips</button> :
      <>
        {!ready && !error && <p role="status">Loading trips…</p>}
        {ready && !trips.length && <p>You have no active trips. <a href="/">Create a trip</a>.</p>}
        {trips.length > 0 && <ul className="roster-list">
          {trips.map(trip => <li key={trip.id} className="card">
            <h2>{trip.name}</h2>
            <p>{trip.destinationLabel} · <time dateTime={trip.departAt}>{new Date(trip.departAt).toLocaleString()}</time></p>
            <p>{statusText[trip.status]} · Drivers {trip.driverCount} · Passengers {trip.passengerCount}</p>
            {trip.expiresAt && <p>Expires <time dateTime={trip.expiresAt}>{new Date(trip.expiresAt).toLocaleString()}</time></p>}
            <a href={`/trips/${trip.id}`} aria-label={`Manage ${trip.name}`}>Manage</a>
          </li>)}
        </ul>}
        {error && <p role="alert">{error}</p>}
        {(cursor || error) && <button type="button" disabled={busy} onClick={() => void load(cursor ?? undefined, !error)}>
          {error ? "Retry loading trips" : "Load more trips"}
        </button>}
      </>}
  </main>;
}

export default function MyTrips() {
  return <SessionView heading="My Trips"><TripList /></SessionView>;
}
