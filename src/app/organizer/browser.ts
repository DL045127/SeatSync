import type { SessionInfo } from "../../contracts/auth.ts";

const markerKey = "groupride.organizer";
const lockName = "groupride.authentication";
const changedEvent = "groupride:organizer";
const returnKey = "groupride.organizer.return";
const profilePath = "/sign-in?view=profile";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export const legacyHeaders = { "X-GroupRide-Protocol": "2", "X-GroupRide-Scope": "legacy" };

type Marker = {
  generation: string;
  instance: string | null;
  pending?: { kind: "verify"; attempt: string } | { kind: "logout" };
};
export type BrowserSession =
  | { kind: "signed-in"; session: SessionInfo; marker: string | null }
  | { kind: "signed-out"; marker: string | null }
  | { kind: "changed"; instance: string; marker: string | null }
  | { kind: "unavailable" };
const initial: Marker = { generation: "", instance: null };

function decode(raw: string | null): Marker {
  if (raw === null) return initial;
  const value = JSON.parse(raw) as Marker;
  if (!value || !uuid.test(value.generation) || (value.instance !== null && !uuid.test(value.instance)) ||
      (value.pending && value.pending.kind !== "logout" &&
        (value.pending.kind !== "verify" || !uuid.test(value.pending.attempt)))) {
    throw new Error("Invalid browser session marker.");
  }
  return value;
}

function publish(instance: string | null, pending?: Marker["pending"]) {
  localStorage.setItem(markerKey, JSON.stringify({ generation: crypto.randomUUID(), instance, pending }));
  window.dispatchEvent(new Event(changedEvent));
}

export function currentMarker(raw: string | null): boolean {
  try { return localStorage.getItem(markerKey) === raw; } catch { return false; }
}

export function onSessionChange(listener: (external: boolean) => void) {
  function storage(event: StorageEvent) {
    if (event.key === markerKey || event.key === null) listener(true);
  }
  window.addEventListener("storage", storage);
  const local = () => listener(false);
  window.addEventListener(changedEvent, local);
  return () => {
    window.removeEventListener("storage", storage);
    window.removeEventListener(changedEvent, local);
  };
}

export function organizerHeaders(session: SessionInfo) {
  return {
    "X-GroupRide-Protocol": "2",
    "X-GroupRide-Session": session.instance,
    "X-GroupRide-Organizer": session.user.id,
  };
}

export async function authRequest(action: string, body: unknown) {
  return fetch("/api/auth/" + action, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    cache: "no-store", signal: AbortSignal.timeout(20_000),
  });
}

async function readSession(instance: string | null, attempt?: string) {
  const response = await fetch("/api/auth/session", {
    headers: {
      ...(instance && { "X-GroupRide-Session": instance }),
      ...(attempt && { "X-GroupRide-Attempt": attempt }),
    },
    cache: "no-store", signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok && response.status !== 409) throw new Error("Session verification unavailable.");
  return { status: response.status, body: await response.json() };
}

export async function browserSession(): Promise<BrowserSession> {
  try {
    const marker = localStorage.getItem(markerKey);
    const saved = decode(marker);
    const { status, body } = await readSession(saved.instance);
    if (!currentMarker(marker)) return { kind: "unavailable" };
    if (status === 409) return { kind: "changed", instance: body.instance, marker };
    if (!body.user) return { kind: "signed-out", marker };
    if (saved.pending) return { kind: "changed", instance: body.instance, marker };
    return { kind: "signed-in", session: body, marker };
  } catch { return { kind: "unavailable" }; }
}

export async function transition<T>(work: () => Promise<T>): Promise<T> {
  if (!navigator.locks) throw new Error("Use a browser that supports Web Locks to sign in or out.");
  return navigator.locks.request(lockName, async () => {
    // Establish writable shared state before any cookie-writing request.
    localStorage.setItem(markerKey + ".probe", "1");
    localStorage.removeItem(markerKey + ".probe");
    return work();
  });
}

export function expectedInstance(state: BrowserSession) {
  if (state.kind === "unavailable") throw new Error("Your session could not be checked. Try again.");
  if (state.kind === "signed-in") return state.session.instance;
  return state.kind === "changed" ? state.instance : null;
}

export async function preflight(snapshot: BrowserSession) {
  const state = await browserSession();
  const expected = expectedInstance(snapshot);
  if (snapshot.kind === "unavailable" || state.kind === "unavailable" ||
      snapshot.marker !== state.marker || expected !== expectedInstance(state)) {
    throw new Error("The browser session changed. Start again from the current session.");
  }
  return expected;
}

export function transitionPending(raw: string | null) {
  try { return !!decode(raw).pending; } catch { return true; }
}

export class CodeRejected extends Error {
  constructor(message: string, readonly marker: string | null) { super(message); }
}

export async function verifySignIn(snapshot: BrowserSession, input: { email: string; challengeId: string; code: string }) {
  return transition(async () => {
    const expected = await preflight(snapshot);
    const attempt = crypto.randomUUID();
    publish(expected, { kind: "verify", attempt });
    let response: Response | undefined;
    try {
      response = await authRequest("email/verify", { ...input, expectedInstance: expected, attemptId: attempt });
    } catch { /* A dropped reply can still set the cookie. Always read it back. */ }

    const { status, body } = await readSession(expected, attempt);
    if (status === 200 && body.attemptId === attempt && body.user?.email === input.email) {
      publish(body.instance);
      return true;
    }
    if (status === 200 && !body.user) publish(null);
    else if (status === 200 && body.instance === expected && snapshot.kind === "signed-in") publish(expected);
    else if (status === 200 && body.instance === expected) publish(null);
    const failure = response && !response.ok ? await response.json().catch(() => null) : null;
    if (failure && response && [400, 401, 429].includes(response.status)) {
      throw new CodeRejected(failure.error?.message ?? "Check the code and try again.", localStorage.getItem(markerKey));
    }
    throw new Error(failure?.error?.message ?? "Sign-in could not be confirmed. Request a fresh code.");
  });
}

export async function signOutBrowser(snapshot: BrowserSession, all: boolean) {
  return transition(async () => {
    const expected = await preflight(snapshot);
    if (!expected) return;
    publish(expected, { kind: "logout" });
    try { await authRequest(all ? "sign-out-all" : "sign-out", { expectedInstance: expected }); }
    catch { /* Readback establishes whether revocation took effect. */ }
    const { status, body } = await readSession(expected);
    if (status === 200 && !body.user) {
      publish(null);
      // A later sign-in must not inherit the trip that opened this profile.
      try { sessionStorage.removeItem(returnKey); } catch { /* Storage may be unavailable. */ }
      return;
    }
    if (status === 200 && body.instance === expected && snapshot.kind === "signed-in") publish(expected);
    throw new Error("Sign-out could not be confirmed. Check the browser session and try again.");
  });
}

export function safeOrganizerPath(path: string | null) {
  if (path === "/" || path === "/create" || path === "/my-trips") return path;
  if (path?.startsWith("/trips/") && uuid.test(path.slice(7))) return path;
  return "/my-trips";
}

const automaticNavigationKey = "groupride.organizer.automaticNavigation";

export function navigateAfterMutation(path: string, fromDialog: boolean) {
  try { sessionStorage.setItem(automaticNavigationKey, path); } catch { /* Storage can fail after a committed mutation. */ }
  // The dialog lives on the trip list. Only the standalone creation page should be replaced.
  if (fromDialog) location.assign(path);
  else location.replace(path);
}

export function deliberateNavigation() {
  try {
    const automatic = sessionStorage.getItem(automaticNavigationKey);
    sessionStorage.removeItem(automaticNavigationKey);
    return automatic !== location.pathname;
  } catch { return false; }
}

export function openSignIn(returnPath: string, view: "sign-in" | "profile" = "sign-in") {
  try { sessionStorage.setItem(returnKey, safeOrganizerPath(returnPath)); } catch { /* default to My Trips */ }
  // Profile visits preserve the originating page. Authentication replaces the current entry.
  if (view === "profile") location.assign(new URL(profilePath, location.origin));
  else location.replace("/sign-in");
}

function canGoBack() {
  // A browser can hide the previous URL while still allowing traversal.
  const navigation = (window as Window & { navigation?: { canGoBack: boolean } }).navigation;
  return navigation?.canGoBack ?? history.length > 1;
}

export function backFromOrganizerPage() {
  if (canGoBack()) history.back();
  else location.replace("/my-trips");
}

export function finishSignIn() {
  let target = "/my-trips";
  let returnPath: string | null = null;
  try {
    returnPath = sessionStorage.getItem(returnKey);
    target = safeOrganizerPath(returnPath);
    sessionStorage.removeItem(returnKey);
  } catch { /* default to My Trips */ }
  // Reauthenticating from a profile must not duplicate its originating trip in history.
  if (location.pathname + location.search === profilePath && returnPath === target && canGoBack()) {
    history.back();
    return;
  }
  location.replace(target);
}
