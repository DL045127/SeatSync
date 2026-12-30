"use client";

import { useEffect, useState } from "react";
import { guestRequest, inviteFromFragment } from "../guestTransport.ts";
import { JoinForm } from "./[inviteId]/JoinForm.tsx";

type Invitation = { name: string; destinationLabel: string; departAt: string; locationMode: "zone" | "address" };

export function GuestInvitation() {
  const [inviteId, setInviteId] = useState<string | null>();
  const [restoration, setRestoration] = useState(0);
  useEffect(() => {
    const read = () => setInviteId(inviteFromFragment(window.location.hash));
    function restore(event: PageTransitionEvent) {
      read();
      // The same fragment can now refer to a deleted, expired or edited trip.
      if (event.persisted) setRestoration(value => value + 1);
    }
    read();
    window.addEventListener("hashchange", read);
    window.addEventListener("pageshow", restore);
    return () => {
      window.removeEventListener("hashchange", read);
      window.removeEventListener("pageshow", restore);
    };
  }, []);
  if (inviteId === undefined) return <p role="status">Loading invitation…</p>;
  if (!inviteId) return <h1>Trip invitation unavailable</h1>;
  return <InvitationDetails key={inviteId + ":" + restoration} inviteId={inviteId} />;
}

function InvitationDetails({ inviteId }: { inviteId: string }) {
  const [result, setResult] = useState<Invitation | null | "error">();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]);
    void guestRequest(inviteId, "invitation", {}, { signal }).then(async response => {
      if (!response.ok && response.status !== 404) throw new Error("Could not load the invitation.");
      const next = response.ok ? await response.json() as Invitation : null;
      if (!controller.signal.aborted && inviteFromFragment(window.location.hash) === inviteId) setResult(next);
    }).catch(() => { if (!controller.signal.aborted) setResult("error"); });
    return () => controller.abort();
  }, [inviteId, attempt]);

  if (result === undefined) return <p role="status">Loading invitation…</p>;
  if (result === "error") return <>
    <p role="alert">Could not load the invitation.</p>
    <button onClick={() => { setResult(undefined); setAttempt(attempt + 1); }}>Retry invitation</button>
  </>;
  if (!result) return <><h1>Trip invitation unavailable</h1><JoinForm inviteId={inviteId} mode="zone" unavailable /></>;
  const departure = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
  return <>
    <header className="page-heading">
      <h1>{result.name}</h1>
      <p>{result.destinationLabel} · Departs <time dateTime={result.departAt}>{departure.format(new Date(result.departAt))} UTC</time></p>
    </header>
    <JoinForm inviteId={inviteId} mode={result.locationMode} />
  </>;
}
