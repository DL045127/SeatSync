"use client";

// Organizer navigation uses document loads so private component state cannot survive a route change.

import { createPortal } from "react-dom";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import {
  authRequest, browserSession, currentMarker, deliberateNavigation, legacyHeaders, onSessionChange, openSignIn,
  organizerHeaders, signOutBrowser, transitionPending, type BrowserSession,
} from "./browser.ts";
import { readPending } from "../trips/pendingStore.ts";

type Ready = Extract<BrowserSession, { kind: "signed-in" | "signed-out" }>;
interface OrganizerView {
  state: Ready;
  headers: Record<string, string>;
  signal: AbortSignal;
  active: () => boolean;
  recheck: () => void;
  renewActivity: () => void;
  beginNavigation: () => boolean;
}

const Context = createContext<OrganizerView | null>(null);
export function useOrganizerView() { return useContext(Context); }

export function LegacyTripSearch({ legacy, children }: { legacy: boolean; children: ReactNode }) {
  const view = useOrganizerView();
  return <Context.Provider value={view && legacy ? { ...view, headers: legacyHeaders } : view}>{children}</Context.Provider>;
}


export function SessionView({ children, heading }: {
  children: ReactNode;
  heading?: string;
}) {
  const [state, setState] = useState<BrowserSession | { kind: "account-changed" }>();
  const [view, setView] = useState<OrganizerView>();
  const surface = useRef<HTMLDivElement>(null);
  const controller = useRef<AbortController | null>(null);
  const navigationStarted = useRef(false);

  useEffect(() => {
    let mounted = true;
    let serial = 0;
    let displayed: Ready | undefined;
    let confirmedOrganizer: string | undefined;
    let expiryTimer: ReturnType<typeof setTimeout> | undefined;
    function mask() {
      if (surface.current) surface.current.hidden = true;
    }
    function invalidate() {
      serial++;
      mask();
      controller.current?.abort();
      displayed = undefined;
      setView(undefined);
    }
    async function check(maskFirst = false) {
      if (document.visibilityState === "hidden") return;
      if (maskFirst) mask();
      const request = ++serial;
      const next = await browserSession();
      if (!mounted || serial !== request) return;
      if ((next.kind !== "signed-in" && next.kind !== "signed-out") || transitionPending(next.marker)) {
        invalidate();
        setState(next.kind === "signed-out" ? { kind: "unavailable" } : next);
        return;
      }
      if (next.kind === "signed-in") {
        if (confirmedOrganizer && confirmedOrganizer !== next.session.user.id) {
          invalidate();
          setState({ kind: "account-changed" });
          return;
        }
        confirmedOrganizer = next.session.user.id;
      }
      if (displayed?.marker !== next.marker || displayed?.kind !== next.kind) {
        controller.current?.abort();
        const guard = new AbortController();
        controller.current = guard;
        displayed = next;
        setView({
          state: next,
          headers: next.kind === "signed-in" ? organizerHeaders(next.session) : legacyHeaders,
          signal: guard.signal,
          active: () => !guard.signal.aborted && currentMarker(next.marker),
          recheck: changed,
          renewActivity: () => {
            if (!guard.signal.aborted && currentMarker(next.marker) && next.kind === "signed-in") {
              void authRequest("activity", { expectedInstance: next.session.instance }).catch(() => {});
            }
          },
          beginNavigation: () => {
            if (navigationStarted.current) return false;
            navigationStarted.current = true;
            return deliberateNavigation();
          },
        });
      }
      if (surface.current) surface.current.hidden = false;
      setState(next);
      clearTimeout(expiryTimer);
      if (next.kind === "signed-in") {
        const ms = Date.parse(next.session.expiresAt) - Date.now();
        if (ms < 2_147_000_000) expiryTimer = setTimeout(() => void check(true), Math.max(1000, ms + 250));

      }
    }
    function changed() { invalidate(); void check(); }
    function resumed() { void check(true); }
    function visibility() { if (document.visibilityState === "hidden") mask(); else resumed(); }
    const unsubscribe = onSessionChange(changed);
    window.addEventListener("pagehide", invalidate);
    window.addEventListener("pageshow", resumed);
    window.addEventListener("focus", resumed);
    document.addEventListener("visibilitychange", visibility);
    const timer = setInterval(() => void check(), 20_000);
    void check();
    return () => {
      mounted = false;
      controller.current?.abort();
      clearInterval(timer);
      clearTimeout(expiryTimer);
      unsubscribe();
      window.removeEventListener("pagehide", invalidate);
      window.removeEventListener("pageshow", resumed);
      window.removeEventListener("focus", resumed);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);

  return <>
    {!view && <main id="main-content" className="page">
      {state?.kind === "changed" ? <><h1>Check your browser session</h1><p>Sign in again to view organizer trips.</p>
        <button onClick={() => openSignIn(location.pathname)}>Continue to sign-in</button></>
        : state?.kind === "account-changed" ? <><h1>Organizer account changed</h1>
          <button onClick={() => location.reload()}>Continue with current account</button></>
        : state?.kind === "unavailable" ? <><p role="status">Organizer session verification is unavailable.</p>
          <a href="/sign-in">Open sign-in</a></>
          : <>{heading && <h1>{heading}</h1>}<p role="status">Checking organizer session…</p></>}
    </main>}
    <div ref={surface}>
      {view && <Context.Provider key={view.state.marker + ":" + view.state.kind} value={view}>{children}</Context.Provider>}
    </div>
  </>;
}

// Mount only the controls for the current view in the shared header.
export function OrganizerNav({ page = "trip" }: { page?: "home" | "trip" | "account" }) {
  const view = useOrganizerView();
  const header = typeof document !== "undefined" && document.getElementById("site-navigation");
  if (!header) return null;
  const label = view?.state.kind === "signed-in" ? "Organizer account" : "Sign in";
  return createPortal(<>
    {page !== "home" && <a className="nav-icon back-trips" href="/my-trips" aria-label="Back to My Trips" title="Back to My Trips">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7" /></svg>
    </a>}
    {page !== "account" && <button className="nav-icon profile" type="button" title={label} aria-label={label}
      onClick={() => openSignIn(location.pathname)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21a8 7 0 0 1 16 0" /></svg>
    </button>}
  </>, header);
}

export function AccountActions({ state }: { state: BrowserSession }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function logout(all: boolean) {
    if (all && !window.confirm("Sign out of every browser for this organizer account?")) return;
    if (readPending() && !window.confirm("A pending request may contain names, locations or private guest details. This tab will keep the request. Sign out now?")) return;
    setBusy(true);
    setError("");
    try {
      await signOutBrowser(state, all);
      location.replace("/sign-in");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not sign out.");
    } finally { setBusy(false); }
  }
  if (state.kind !== "signed-in" && state.kind !== "changed") return null;
  return <section className="card">
    {state.kind === "signed-in" && <p>Signed in as <strong>{state.session.user.email}</strong></p>}
    <button type="button" disabled={busy} onClick={() => void logout(false)}>Sign out of this browser</button>{" "}
    {state.kind === "signed-in" && <button type="button" disabled={busy} onClick={() => void logout(true)}>Sign out all browsers</button>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
