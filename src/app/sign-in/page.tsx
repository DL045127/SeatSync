"use client";

// Organizer navigation uses document loads so private component state cannot survive a route change.

import { useEffect, useRef, useState, type FormEvent } from "react";
import { emailSchema } from "../../contracts/auth.ts";
import {
  authRequest, browserSession, currentMarker, CodeRejected, expectedInstance, finishSignIn, onSessionChange,
  preflight, transition, verifySignIn, type BrowserSession,
} from "../organizer/browser.ts";
import { AccountActions, OrganizerNav } from "../organizer/SessionView.tsx";

type Challenge = {
  id: string;
  email: string;
  label: string;
  issued: string;
  snapshot: BrowserSession;
  receivedAt: number;
  resendAfter: number;
};

export default function SignIn() {
  const [session, setSession] = useState<BrowserSession>();
  const [profileRequested, setProfileRequested] = useState(false);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [challenge, setChallenge] = useState<Challenge>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const formGeneration = useRef(0);
  const verifying = useRef(false);
  const observed = useRef<BrowserSession | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    let sequence = 0;
    const profile = new URLSearchParams(location.search).get("view") === "profile";
    function clearForm() {
      formGeneration.current++;
      setChallenge(undefined);
      setEmail("");
      setCode("");
      setBusy(false);
      setError("The browser session changed. Request a new code.");
    }
    function refresh() {
      const request = ++sequence;
      const ownVerification = verifying.current;
      void browserSession().then(value => {
        if (!alive || request !== sequence) return;
        const previous = observed.current;
        // Verification owns its redirect, including the validated trip return path.
        if (value.kind === "signed-in" && !profile && !ownVerification && !previous) {
          location.replace("/my-trips");
          return;
        }
        if (!ownVerification && previous && (
          value.kind === "unavailable" || previous.kind === "unavailable" ||
          value.marker !== previous.marker || expectedInstance(value) !== expectedInstance(previous)
        )) clearForm();
        setProfileRequested(profile);
        observed.current = value;
        setSession(value);
      });
    }
    function changed(external: boolean) {
      if (external || !verifying.current) {
        clearForm();
        setSession(undefined);
      }
      refresh();
    }
    function hidden() { clearForm(); setSession(undefined); sequence++; }
    refresh();
    const unsubscribe = onSessionChange(changed);
    window.addEventListener("pagehide", hidden);
    window.addEventListener("pageshow", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      alive = false;
      unsubscribe();
      window.removeEventListener("pagehide", hidden);
      window.removeEventListener("pageshow", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  async function requestCode(resend = false) {
    if (!session) return;
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) { setError("Enter a valid email address."); return; }
    if (resend && challenge && Date.now() < challenge.receivedAt + challenge.resendAfter * 1000) {
      setError("Wait at least a minute after requesting your code before resending.");
      return;
    }
    const generation = formGeneration.current;
    setBusy(true);
    setError("");
    try {
      await transition(async () => {
        const snapshot = session;
        const expected = await preflight(snapshot);
        if (resend && challenge &&
            (snapshot.kind === "unavailable" || challenge.snapshot.kind === "unavailable" ||
              snapshot.marker !== challenge.snapshot.marker || expected !== expectedInstance(challenge.snapshot))) {
          setChallenge(undefined);
          throw new Error("The browser session changed. Request a new code.");
        }
        const response = await authRequest("email/request", {
          email: parsed.data, expectedInstance: expected,
          ...(resend && challenge && { resendChallengeId: challenge.id }),
        });
        const body = await response.json();
        if (generation !== formGeneration.current || snapshot.kind === "unavailable" || !currentMarker(snapshot.marker)) return;
        if (!response.ok) throw new Error(body.error?.message ?? "Could not send a code.");
        setCode("");
        setChallenge({ id: body.challengeId, email: parsed.data, label: body.label,
          issued: body.issuedAt ?? new Date().toISOString(), snapshot, receivedAt: Date.now(), resendAfter: body.resendAfter });
      });
    } catch (error) {
      if (generation === formGeneration.current) setError(error instanceof Error ? error.message : "Could not send a code.");
    } finally { if (generation === formGeneration.current) setBusy(false); }
  }

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!challenge || busy) return;
    const generation = formGeneration.current;
    verifying.current = true;
    setBusy(true);
    setError("");
    try {
      await verifySignIn(challenge.snapshot, { email: challenge.email, challengeId: challenge.id, code });
      if (generation === formGeneration.current) finishSignIn();
    } catch (error) {
      if (generation !== formGeneration.current) return;
      if (error instanceof CodeRejected && currentMarker(error.marker) && challenge.snapshot.kind !== "unavailable") {
        setChallenge({ ...challenge, snapshot: { ...challenge.snapshot, marker: error.marker } });
      } else setChallenge(undefined);
      setCode("");
      setError(error instanceof Error ? error.message : "Could not confirm sign-in.");
    } finally {
      verifying.current = false;
      if (generation === formGeneration.current) setBusy(false);
    }
  }

  const profile = profileRequested && session?.kind === "signed-in";
  if (session?.kind === "signed-in" && !profile) {
    return <main className="page sign-in-page" id="main-content">
      {error && <p role="alert">{error}</p>}
      <a href="/my-trips">Continue to My Trips</a>
    </main>;
  }
  return <main className="page sign-in-page" id="main-content" tabIndex={-1}>
    <header className="page-heading">
      <h1>{profile ? "Organizer profile" : "Organizer sign-in"}</h1>
      {profile && <OrganizerNav page="account" />}
      <p>{profile ? "To switch accounts, request a code for another email address."
        : "We’ll email you a six-digit code. Your verified mailbox controls access to your active trips."}</p>
    </header>
    {session && <AccountActions state={session} />}
    {challenge ? <form className="card create-form" onSubmit={verify}>
      <p>Code for {challenge.email} · Request {challenge.label} · {new Date(challenge.issued).toLocaleTimeString()}</p>
      <label>Verification code
        <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6}
          value={code} onChange={event => setCode(event.target.value)} required disabled={busy} />
      </label>
      <button type="submit" disabled={busy}>Verify code</button>
      <button type="button" disabled={busy} onClick={() => void requestCode(true)}>Resend code</button>
      <button type="button" disabled={busy} onClick={() => { setChallenge(undefined); setError(""); }}>Change email</button>
    </form> : <form className="card create-form" onSubmit={event => { event.preventDefault(); void requestCode(); }}>
      <label>Email address
        <input type="email" autoComplete="email" maxLength={254} value={email}
          onChange={event => setEmail(event.target.value)} required disabled={busy} />
      </label>
      <p className="field-hint">Email addresses are matched without regard to case. If you lose access to your mailbox, you can recover trips only while an existing session remains active.</p>
      <button type="submit" disabled={busy || !session}>Email a code</button>
    </form>}
    {error && <p role="alert">{error}</p>}
  </main>;
}
