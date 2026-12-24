"use client";

// Organizer navigation uses document loads so private component state cannot survive a route change.

import { createPortal } from "react-dom";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import {
  authRequest, backFromOrganizerPage, browserSession, currentMarker, deliberateNavigation, legacyHeaders, onSessionChange, openSignIn,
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
  signOut: (state: Ready) => Promise<void>;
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
  // Keep any sign-out error outside the private view, which unmounts during logout.
  const { logout, error } = useSignOut();

  useEffect(() => {
    let mounted = true;
    let serial = 0;
    let displayed: Ready | undefined;
    let confirmedOrganizer: string | undefined;
    let expiryTimer: ReturnType<typeof setTimeout> | undefined;
    // A history traversal can reload the document or restore it from the back/forward cache.
    const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    let restoring = navigation?.type === "back_forward";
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
      if (restoring && next.kind === "signed-out" && history.state?.organizerPage) {
        invalidate();
        location.replace("/sign-in");
        return;
      }
      restoring = false;
      if (next.kind === "signed-in") {
        if (confirmedOrganizer && confirmedOrganizer !== next.session.user.id) {
          invalidate();
          setState({ kind: "account-changed" });
          return;
        }
        // Mark only this entry, without storing identity or granting access to a trip.
        if (!history.state?.organizerPage) {
          history.replaceState({ ...history.state, organizerPage: true }, "");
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
          signOut: logout,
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
    function pageShown(event: PageTransitionEvent) {
      if (event.persisted) restoring = true;
      resumed();
    }
    function visibility() { if (document.visibilityState === "hidden") mask(); else resumed(); }
    const unsubscribe = onSessionChange(changed);
    window.addEventListener("pagehide", invalidate);
    window.addEventListener("pageshow", pageShown);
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
      window.removeEventListener("pageshow", pageShown);
      window.removeEventListener("focus", resumed);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [logout]);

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
    {error && <p className="page" role="alert">{error}</p>}
    <div ref={surface}>
      {view && <Context.Provider key={view.state.marker + ":" + view.state.kind} value={view}>{children}</Context.Provider>}
    </div>
  </>;
}

// Mount only the controls for the current view in the shared header.
export function OrganizerNav({ page = "trip", onViewProfile }: {
  page?: "home" | "trip" | "account";
  onViewProfile?: () => void;
}) {
  const view = useOrganizerView();
  const header = typeof document !== "undefined" && document.getElementById("site-navigation");
  if (!header) return null;
  const signedIn = view?.state.kind === "signed-in";
  const label = signedIn ? "Organizer account" : "Sign in";
  const openAccount = () => {
    onViewProfile?.();
    openSignIn(location.pathname, "profile");
  };
  return createPortal(<>
    {page !== "home" && <button className="nav-icon back-trips" type="button" aria-label="Back" title="Back" onClick={backFromOrganizerPage}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7" /></svg>
    </button>}
    {page !== "account" && <button className="nav-icon profile" type="button" title={label} aria-label={label}
      popoverTarget={signedIn ? "organizer-menu" : undefined} onClick={signedIn ? undefined : () => openSignIn(location.pathname)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21a8 7 0 0 1 16 0" /></svg>
    </button>}
    {page !== "account" && signedIn && <div id="organizer-menu" popover="auto" className="profile-dropdown">
      <button type="button" onClick={openAccount}>View profile</button>
      <button type="button" onClick={() => void view.signOut(view.state)}>Sign out</button>
    </div>}
  </>, header);
}

function useSignOut() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const logout = useCallback(async (state: BrowserSession, all = false) => {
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
  }, []);
  return { logout, busy, error };
}

export function AccountActions({ state }: { state: BrowserSession }) {
  const { logout, busy, error } = useSignOut();
  if (state.kind !== "signed-in" && state.kind !== "changed") return null;
  return <section className="card">
    {state.kind === "signed-in" && <p>Signed in as <strong>{state.session.user.email}</strong></p>}
    <button type="button" disabled={busy} onClick={() => void logout(state)}>Sign out of this browser</button>{" "}
    {state.kind === "signed-in" && <button type="button" disabled={busy} onClick={() => void logout(state, true)}>Sign out all browsers</button>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
