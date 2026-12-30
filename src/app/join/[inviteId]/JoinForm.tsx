"use client";

import { useEffect, useState, type FormEvent } from "react";
import { LIMITS, normalizeAddDriver, normalizeAddRequest, type GuestTripStatus } from "../../../contracts/index.ts";
import { guestRequest, inviteFromFragment } from "../../guestTransport.ts";
import { Attribution } from "../../locations/Attribution.tsx";
import { LocationPicker, type Selection } from "../../locations/LocationPicker.tsx";
import { claimSlot, clearPendingIfOwner, isTerminalForKey, markGuestPassCleanup, readPending, samePending, storageWritable, type StoredOperation } from "../../trips/pendingStore.ts";
import type { PendingOperation } from "../../trips/reducer.ts";

import {
  discardUninstalledPass, guestPassKey, hideGuestPass, newGuestPass, passExpiry, readGuestPass,
  rememberGuestPass, renewGuestPass, retryGuestForgets, type GuestPass,
} from "./guestPassStore.ts";

import {
  changeRegistration, registrationFromFragment, registrationKey, sameRegistration, savedRegistration, type Registration,
} from "./registrationStore.ts";

const zones = new Set(["north", "east", "south", "west"]);

function registrationFromUrl() {
  return registrationFromFragment(window.location.hash);
}

function matchesInvite(inviteId: string): boolean {
  if (window.location.pathname === "/join") return inviteFromFragment(window.location.hash) === inviteId;
  return window.location.pathname.replace(/\/$/, "").toLowerCase() === `/join/${inviteId}`;
}

function registrationUrl(registration: Registration, inviteId: string): string {
  const url = new URL(window.location.href);
  const fragment = new URLSearchParams();
  if (url.pathname === "/join") fragment.set("invite", inviteId);
  fragment.set("leave", `${registration.role}.${registration.token}`);
  url.hash = fragment.toString();
  return url.href;
}

type RegistrationStatus = GuestTripStatus | "invalid" | "error";

function matchesPage(op: PendingOperation, route: string, registration: Registration | null | "invalid"): boolean {
  if (registration === "invalid" || op.method !== "POST") return false;
  if (op.canonicalRoute !== route + "/leave") {
    return !registration && (op.canonicalRoute === route + "/drivers" || op.canonicalRoute === route + "/requests");
  }
  const body = op.normalizedBody as Partial<Registration> | null;
  return !!registration && body?.role === registration.role && body.token === registration.token;
}

function statusMessage(status: GuestTripStatus, role: Registration["role"]): string {
  if (status.state === "awaiting_plan") return "Awaiting a saved plan from the organizer.";
  if (status.state !== "saved_plan") return "";
  if (role === "passenger") {
    return status.assignedCount ? "You have a saved ride assignment." : "There is a saved plan, and you are unassigned.";
  }
  return status.assignedCount === 1 ? "The saved plan assigns you 1 passenger."
    : `The saved plan assigns you ${status.assignedCount} passengers.`;
}

export function JoinForm({ inviteId, mode, unavailable = false }: {
  inviteId: string;
  mode: "zone" | "address";
  unavailable?: boolean;
}) {
  const [role, setRole] = useState<"drivers" | "requests">("requests");
  const [address, setAddress] = useState<Selection | null>(null);
  const [guestPass, setGuestPass] = useState<GuestPass | null>(null);
  const [remember, setRemember] = useState(false);
  const [selectedPass, setSelectedPass] = useState<{ secret: string; provider: string; attribution: string } | null>(null);
  const usingPass = selectedPass !== null;
  const [pickerReset, setPickerReset] = useState(0);
  const [passNotice, setPassNotice] = useState("");
  const [pending, setPending] = useState<StoredOperation | null>(null);
  const [busy, setBusy] = useState(false);
  const [joined, setJoined] = useState<Registration | null>(null);
  const [link, setLink] = useState<"loading" | "invalid" | "ready">("loading");
  const [saved, setSaved] = useState<Registration | null>(null);
  const [registerAnother, setRegisterAnother] = useState(false);
  const [justJoined, setJustJoined] = useState(false);
  const [completedWithoutLink, setCompletedWithoutLink] = useState<Registration["role"] | null>(null);
  const [status, setStatus] = useState<RegistrationStatus | null>(null);
  const [statusAttempt, setStatusAttempt] = useState(0);
  const [error, setError] = useState("");
  const route = `/api/invites/${inviteId}`;
  const driver = role === "drivers";

  const visiblePending = pending && matchesPage(pending, route, joined) ? pending : null;
  const terminalStatus = status === "invalid" || (typeof status === "object" && status?.state === "left");

  useEffect(() => {
    function readLink() {
      const registration = registrationFromUrl();
      setLink(registration === "invalid" ? "invalid" : "ready");
      setJoined(registration === "invalid" ? null : registration);
      setRegisterAnother(false);
      const stored = savedRegistration(inviteId);
      if (unavailable && stored) void changeRegistration(inviteId, stored, null);
      setSaved(stored);
      setJustJoined(false);
      setCompletedWithoutLink(null);
      setStatus(null);
      setError("");
      setRole("requests");
      setAddress(null);
      setSelectedPass(null);
      setRemember(false);
      setPassNotice("");
      setPickerReset(value => value + 1);
      const op = readPending();
      setPending(op?.scope === "guest" && matchesPage(op, route, registration) ? op : null);
    }
    function syncSaved(event: StorageEvent) {
      if (event.key === null || event.key === registrationKey(inviteId)) {
        setSaved(savedRegistration(inviteId));
      }
    }
    readLink();
    window.addEventListener("hashchange", readLink);
    window.addEventListener("storage", syncSaved);
    return () => {
      window.removeEventListener("hashchange", readLink);
      window.removeEventListener("storage", syncSaved);
    };
  }, [inviteId, route, unavailable]);

  useEffect(() => {
    if (!joined || unavailable || terminalStatus) return;
    let controller: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function stop() {
      clearTimeout(timer);
      controller?.abort();
      controller = undefined;
    }
    async function refresh() {
      if (document.visibilityState !== "visible" || controller || !matchesInvite(inviteId) || !sameRegistration(joined, registrationFromUrl())) return;
      clearTimeout(timer);
      const currentRequest = new AbortController();
      controller = currentRequest;
      const signal = AbortSignal.any([currentRequest.signal, AbortSignal.timeout(10_000)]);
      try {
        const response = await guestRequest(inviteId, "status", joined, { signal });
        const current = response.ok ? await response.json() as GuestTripStatus
          : response.status === 404 ? "invalid" : "error";
        if (currentRequest.signal.aborted || !matchesInvite(inviteId) || !sameRegistration(joined, registrationFromUrl())) return;
        if (current === "invalid" || (typeof current === "object" && current.state === "left")) {
          void changeRegistration(inviteId, joined, null).then(() => setSaved(savedRegistration(inviteId)));
        }
        setStatus(current);
        // A pending leave still needs its own receipt, even if status now says left.
        if (!visiblePending && typeof current === "object" && current.state !== "left") {
          timer = setTimeout(refresh, 5_000);
        }
      } catch {
        if (!currentRequest.signal.aborted && matchesInvite(inviteId) && sameRegistration(joined, registrationFromUrl())) setStatus("error");
      } finally {
        if (controller === currentRequest) controller = undefined;
      }
    }
    function visibilityChanged() {
      if (document.visibilityState === "visible") void refresh();
      else stop();
    }
    void refresh();
    document.addEventListener("visibilitychange", visibilityChanged);
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    window.addEventListener("pagehide", stop);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", visibilityChanged);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", refresh);
      window.removeEventListener("pagehide", stop);
    };
  }, [inviteId, joined, statusAttempt, unavailable, visiblePending, terminalStatus]);

  useEffect(() => {
    if (mode !== "address") return;
    let expiryTimer: ReturnType<typeof setTimeout> | undefined;
    function refreshPass() {
      clearTimeout(expiryTimer);
      const pass = readGuestPass();
      if (pass?.expiresAt != null) {
        // A new pass can outlive the largest browser timer delay.
        expiryTimer = setTimeout(refreshPass, Math.max(0, Math.min(2_147_483_647, pass.expiresAt - Date.now())));
      }
      setGuestPass(pass);
      if (selectedPass && selectedPass.secret !== pass?.secret) {
        setSelectedPass(null);
        setAddress(null);
        setPickerReset(value => value + 1);
      }
    }
    function storageChanged(event: StorageEvent) {
      if (event.key === guestPassKey || event.key === null) refreshPass();
    }
    const retry = () => void retryGuestForgets(inviteId);
    refreshPass();
    retry();
    window.addEventListener("storage", storageChanged);
    window.addEventListener("focus", refreshPass);
    window.addEventListener("pageshow", refreshPass);
    document.addEventListener("visibilitychange", refreshPass);
    window.addEventListener("online", retry);
    return () => {
      clearTimeout(expiryTimer);
      window.removeEventListener("storage", storageChanged);
      window.removeEventListener("focus", refreshPass);
      window.removeEventListener("pageshow", refreshPass);
      document.removeEventListener("visibilitychange", refreshPass);
      window.removeEventListener("online", retry);
    };
  }, [inviteId, joined, mode, selectedPass, guestPass?.expiresAt]);

  async function selectGuestPass(pass: GuestPass) {
    if (readGuestPass()?.secret !== pass.secret) return;
    setBusy(true);
    setPassNotice("");
    try {
      const response = await guestRequest(inviteId, "place", { action: "use", secret: pass.secret }, { signal: AbortSignal.timeout(5_000) });
      if (!matchesInvite(inviteId)) return;
      if (response.status === 404) {
        await hideGuestPass(pass.secret, false);
        setGuestPass(readGuestPass());
        setPassNotice("Remembered address is unavailable. Choose a pickup address.");
      } else if (response.ok) {
        const selection = await response.json() as Selection & { provider: string; attribution: string; expiresAt: number };
        const expiresAt = passExpiry(selection.expiresAt);
        if (expiresAt === null) throw new Error("Missing remembered pickup expiry.");
        if (!await renewGuestPass({ secret: pass.secret, label: selection.label }, expiresAt)) return;
        const saved = readGuestPass();
        setGuestPass(saved);
        if (saved?.secret !== pass.secret) return;
        setAddress(selection);
        setSelectedPass({ secret: pass.secret, provider: selection.provider, attribution: selection.attribution });
        setRemember(false);
      } else if (response.status === 409 && (await response.json()).error?.code === "GUEST_PASS_PROVIDER_MISMATCH") {
        setPassNotice("This trip uses a different address provider. You can use the remembered pickup on a compatible invite or forget it here.");
      } else {
        setPassNotice("Couldn’t load the remembered address. Try again.");
      }
    } catch {
      setPassNotice("Couldn’t load the remembered address. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function forgetGuestPass(pass: GuestPass) {
    try {
      if (!await hideGuestPass(pass.secret, true)) return;
      setGuestPass(readGuestPass());
      if (selectedPass?.secret === pass.secret) {
        setSelectedPass(null);
        setAddress(null);
        setPickerReset(value => value + 1);
      }
      setPassNotice("Remembered address removed from this browser.");
      void retryGuestForgets(inviteId);
    } catch {
      setPassNotice("Couldn’t remove the remembered address from this browser.");
    }
  }

  const passControls = guestPass && (
    <button type="button" disabled={busy} onClick={() => void forgetGuestPass(guestPass)}>Forget remembered address</button>
  );

  async function finishGuestPass(
    op: StoredOperation,
    pass: NonNullable<PendingOperation["guestPass"]>,
    expiresAt: number | null,
  ): Promise<{ result: "saved" | "discarded" | "retry"; operation: StoredOperation }> {
    const ownsSlot = () => samePending(readPending(false), op);
    if (!ownsSlot()) return { result: "retry", operation: op };
    if (!pass.cleanupPending) {
      try {
        if (await rememberGuestPass({ label: pass.label, secret: pass.secret, expiresAt },
          pass.previousRevision ?? pass.previousSecret ?? null, ownsSlot)) {
          void retryGuestForgets(inviteId);
          return { result: "saved", operation: op };
        }
      } catch {
        // A failed local installation must retire only this registration's pass.
      }

      const cleanup = markGuestPassCleanup(op);
      if (!cleanup) return { result: "retry", operation: op };
      op = cleanup;
      setPending(cleanup);
    }
    if (!ownsSlot()) return { result: "retry", operation: op };
    const discarded = await discardUninstalledPass(inviteId, pass.secret);
    return { result: discarded ? "discarded" : "retry", operation: op };
  }

  async function send(op: StoredOperation) {
    if (!matchesInvite(inviteId) || !matchesPage(op, route, registrationFromUrl())) return;
    if (op.scope !== "guest" || !samePending(readPending(false), op) || !storageWritable()) {
      setError("The saved request is missing, unreadable or changed. Retry is blocked.");
      return;
    }
    const isCurrent = () => matchesInvite(inviteId) && matchesPage(op, route, registrationFromUrl());
    setBusy(true);
    setError("");
    const leaving = op.canonicalRoute === route + "/leave";
    const action = leaving ? "leave" : op.canonicalRoute.endsWith("/drivers") ? "drivers" : "requests";
    const uncertain = leaving ? "We couldn’t confirm that you left. Retry to check the same request."
      : "We couldn’t confirm your registration. Retry to check the same submission.";
    try {
      const response = await guestRequest(inviteId, action, op.normalizedBody, { key: op.key });
      const body = await response.json();
      if (!isTerminalForKey(op.key, body)) {
        if (isCurrent()) setError(body.error?.code === "TRAFFIC_LIMIT" ? "Too many requests. Wait and retry the saved registration." : uncertain);
        return;
      }
      const current = readPending(false);
      if (!current || !samePending(current, op)) {
        if (isCurrent()) setError("The saved request is missing, unreadable or changed. Retry is blocked.");
        return;
      }
      if (!isCurrent()) {
        // The shared invite still needs to deliver the registration receipt.
        if (!leaving && response.ok) return;
        clearPendingIfOwner(op.key);
        setPending(current => current?.key === op.key ? null : current);
        return;
      }
      if (response.ok) {
        if (leaving) {
          setJustJoined(false);
          if (joined) void changeRegistration(inviteId, joined, null).then(() => setSaved(savedRegistration(inviteId)));
          setStatus({ state: "left" });
        } else {
          if (current.guestPass) {
            if (body.passSaved === true) {
              const { result, operation } = await finishGuestPass(current, current.guestPass, passExpiry(body.passExpiresAt));
              if (!isCurrent()) return;
              if (!samePending(readPending(false), operation)) {
                setError("The saved request is missing, unreadable or changed. Retry is blocked.");
                return;
              }
              op = operation;
              if (result === "retry") {
                setError("Your registration succeeded. Retry to finish handling the remembered address.");
                return;
              }
              setGuestPass(readGuestPass());
              if (result === "discarded") {
                setPassNotice("Your registration succeeded. This browser couldn’t remember the address.");
              }
            } else {
              setPassNotice("Your registration succeeded. The address wasn’t remembered.");
            }
          }
          const registeredRole = op.canonicalRoute.endsWith("/drivers") ? "driver" : "passenger";
          if (typeof body.leaveToken === "string") {
            const registration: Registration = { role: registeredRole, token: body.leaveToken };
            window.history.replaceState(null, "", registrationUrl(registration, inviteId));
            setJoined(registration);
            setStatus(null);
            setJustJoined(true);
          } else {
            setCompletedWithoutLink(registeredRole);
          }
        }
      } else {
        setError(body.error?.message ?? (leaving ? "Could not leave the trip." : "Registration could not be saved."));
        if (body.error?.code === "LOCATION_SELECTION_INVALID") {
          setAddress(null);
          setSelectedPass(null);
          setPickerReset(value => value + 1);
        }
      }
      clearPendingIfOwner(op.key);
      setPending(null);
    } catch {
      if (isCurrent()) setError(uncertain);
    } finally {
      setBusy(false);
    }
  }

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || visiblePending || joined || completedWithoutLink) return;
    const form = new FormData(event.currentTarget);
    const name = form.get("name");
    const seatCapacity = Number(form.get("seats"));
    const maxDetourMinutes = Number(form.get("detour"));
    const zoneId = form.get("zone");
    if (mode === "address" && !address) return;
    let normalizedBody: ReturnType<typeof normalizeAddDriver> | ReturnType<typeof normalizeAddRequest>;
    try {
      if (driver) {
        normalizedBody = normalizeAddDriver(mode === "zone"
          ? { name, zoneId, seatCapacity }
          : { name, startSelectionToken: address?.token, seatCapacity, maxDetourMinutes }, zones);
      } else {
        normalizedBody = normalizeAddRequest(mode === "zone"
          ? { name, zoneId }
          : { name, pickupSelectionToken: address?.token }, zones);
      }
    } catch {
      setError("Check your name and the registration fields.");
      return;
    }
    if (!driver && mode === "address" && remember && address && !usingPass) {
      setBusy(true);
      try {
        const { pass, hash } = await newGuestPass(address.label);
        submit(route + "/" + role, { ...normalizedBody, passHash: hash }, pass);
      } catch {
        setError("This browser couldn’t prepare a remembered address. Clear the checkbox to register without it.");
        setBusy(false);
      }
    } else {
      submit(route + "/" + role, normalizedBody);
    }
  }

  function submit(canonicalRoute: string, normalizedBody: unknown, guestPass?: PendingOperation["guestPass"]) {
    const op: StoredOperation = { key: crypto.randomUUID(), method: "POST", canonicalRoute, normalizedBody, tripId: null, scope: "guest", ...(guestPass ? { guestPass } : {}) };
    if (!matchesInvite(inviteId) || !matchesPage(op, route, registrationFromUrl())) {
      setBusy(false);
      return;
    }
    const claim = claimSlot(op);
    if (!claim.ok) {
      setBusy(false);
      setError(claim.reason === "blocked" ? "This browser couldn’t store a retry. Allow session storage and try again."
        : "This tab has an unfinished request. Return to the link where you started it to retry.");
      return;
    }
    setPending(op);
    void send(op);
  }

  async function updateSaved(next: Registration | null) {
    if (!matchesInvite(inviteId)) return;
    if (next && !sameRegistration(next, registrationFromUrl())) return;
    const changed = await changeRegistration(inviteId, saved, next);
    if (!matchesInvite(inviteId)) return;
    setSaved(savedRegistration(inviteId));
    if (!changed) {
      setError("Couldn’t update the saved registration. Check browser storage or changes in another tab.");
      return;
    }
    setError("");
  }

  if (link === "loading") return null;

  if (visiblePending) {
    const leaving = visiblePending.canonicalRoute === route + "/leave";
    return (
      <section className="card notice">
        <p role="status">{leaving ? "A leave request is awaiting confirmation." : "A registration is awaiting confirmation."}</p>
        {joined && status && typeof status === "object" && (
          <p>{status.state === "left" ? "This registration is already inactive." : statusMessage(status, joined.role)}</p>
        )}
        <button type="button" className="primary" disabled={busy} onClick={() => void send(visiblePending)}>
          {leaving ? "Retry leaving" : "Retry registration"}
        </button>
        {error && <p role="alert">{error}</p>}
      </section>
    );
  }

  if (unavailable) return error ? <p role="alert">{error}</p> : null;

  if (link === "invalid" || (!joined && saved && !registerAnother && !completedWithoutLink)) {
    return <section className="card notice">
      {link === "invalid" ? <>
        <h2>This private registration link is incomplete or invalid</h2>
        <p>Open the full private link or ask the organizer to check your registration.</p>
      </> : <h2>This browser has a saved registration</h2>}
      {saved && <>
        <button type="button" className="primary" onClick={() => {
          const current = savedRegistration(inviteId);
          if (!matchesInvite(inviteId) || !sameRegistration(saved, current)) {
            setSaved(current);
            setError("The saved registration changed. Check the current choice.");
            return;
          }
          window.location.hash = new URL(registrationUrl(saved, inviteId)).hash;
        }}>View saved registration</button>
        {link === "ready" && <button type="button" onClick={() => setRegisterAnother(true)}>Register someone else</button>}
        <button type="button" onClick={() => void updateSaved(null)}>Forget saved registration</button>
      </>}
      {error && <p role="alert">{error}</p>}
    </section>;
  }

  if (joined && typeof status === "object" && status?.state === "left") {
    return <section className="card notice"><h2>You left the trip</h2>{passControls}{passNotice && <p role="status">{passNotice}</p>}</section>;
  }

  if (joined && status === "invalid") {
    return <section className="card notice"><h2>This private registration link is invalid</h2></section>;
  }

  if (joined) return (
    <section className="card notice">
      <h2>{justJoined ? "You’re registered" : "Manage your registration"}</h2>
      {justJoined && <p>You joined as a {joined.role}. The organizer can now include you in the carpool plan.</p>}
      {status === null && <p role="status">Checking your registration…</p>}
      {status === "error" && (
        <div>
          <p role="alert">Couldn’t check your registration.</p>
          <button type="button" onClick={() => {
            setStatus(null);
            setStatusAttempt(attempt => attempt + 1);
          }}>Try again</button>
        </div>
      )}
      {status && typeof status === "object" && <p role="status">{statusMessage(status, joined.role)}</p>}
      <p>Save this private link if you might need to leave later.</p>
      <label>Private registration link
        <input readOnly value={registrationUrl(joined, inviteId)} onFocus={event => event.target.select()} />
      </label>
      {status && typeof status === "object" && (sameRegistration(saved, joined) ? <>
        <p>Saved in this browser. Forgetting the link won’t remove you from the trip.</p>
        <button type="button" onClick={() => void updateSaved(null)}>Forget saved registration</button>
      </> : <>
        <p>Only save on a personal device. Anyone using this browser can view this registration or leave the trip.</p>
        <button type="button" onClick={() => void updateSaved(joined)}>
          {saved ? "Replace saved registration for this trip" : "Remember registration on this browser"}
        </button>
      </>)}
      <button type="button" disabled={busy || !status || typeof status !== "object"} onClick={() => {
        if (window.confirm("Leave this trip and remove yourself from its active roster?")) submit(route + "/leave", joined);
      }}>Leave trip</button>
      {passControls}
      {passNotice && <p role="status">{passNotice}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );

  if (completedWithoutLink) return (
    <section className="card notice">
      <h2>You’re registered</h2>
      <p>You joined as a {completedWithoutLink}. Ask the organizer if you need to leave the trip.</p>
    </section>
  );

  return (
    <form className="card create-form" onSubmit={register}>
      <h2>Join this trip</h2>
      <label>Join as
        <select disabled={busy} value={role} onChange={event => {
          setRole(event.target.value === "drivers" ? "drivers" : "requests");
          setAddress(null);
          setSelectedPass(null);
          setRemember(false);
          setError("");
        }}>
          <option value="requests">Passenger</option>
          <option value="drivers">Driver</option>
        </select>
      </label>
      <label>Name<input name="name" autoComplete="name" required maxLength={LIMITS.participantNameCodePoints} /></label>
      {mode === "zone" ? (
        <label>Pickup zone
          <select name="zone" required defaultValue="">
            <option value="" disabled>Choose a zone</option>
            {[...zones].map(zone => <option key={zone} value={zone}>{zone}</option>)}
          </select>
        </label>
      ) : (
        <>
          <div hidden={usingPass}>
            <LocationPicker key={role} inviteId={inviteId} purpose={driver ? "driver_start" : "pickup"}
              label={driver ? "Starting address" : "Pickup address"} disabled={busy} resetSignal={pickerReset} onSelect={setAddress} />
          </div>
          {selectedPass && address && (
            <div>
              <p>Selected: {address.label}</p>
              <p><Attribution provider={selectedPass.provider} sources={[selectedPass.attribution]} /></p>
              <button type="button" disabled={busy} onClick={() => {
                setSelectedPass(null);
                setAddress(null);
                setPickerReset(value => value + 1);
              }}>Choose another pickup</button>
            </div>
          )}
        </>
      )}
      {mode === "address" && !driver && (
        <>
          {guestPass && !usingPass && (
            <button type="button" disabled={busy} onClick={() => void selectGuestPass(guestPass)}>Use remembered pickup{guestPass.expiresAt === null ? "" : ` · ${guestPass.label}`}</button>
          )}
          {passControls}
          {!usingPass && (
            <label className="checkbox-label">
              <input type="checkbox" checked={remember} disabled={busy} onChange={event => setRemember(event.target.checked)} />
              Remember this address on this device. Anyone using this browser profile will see it.
            </label>
          )}
          {passNotice && <p role="status">{passNotice}</p>}
        </>
      )}
      {driver && (
        <label>Seats available
          <input name="seats" type="number" min={1} max={LIMITS.seatMax} defaultValue={1} required />
        </label>
      )}
      {driver && mode === "address" && (
        <label>Detour limit per passenger (minutes)
          <input name="detour" type="number" min={LIMITS.detourMinutesMin} max={LIMITS.detourMinutesMax}
            defaultValue={15} required />
        </label>
      )}
      <button type="submit" disabled={busy || (mode === "address" && !address)}>Join as {driver ? "driver" : "passenger"}</button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
