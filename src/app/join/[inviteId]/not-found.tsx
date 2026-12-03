"use client";

import { usePathname } from "next/navigation";
import { JoinForm } from "./JoinForm.tsx";

export default function InviteNotFound() {
  const inviteId = /^\/join\/([0-9a-f-]{36})\/?$/i.exec(usePathname())?.[1];
  return (
    <main className="page join-page" id="main-content" tabIndex={-1}>
      <h1>Trip invitation unavailable</h1>
      {inviteId && <JoinForm inviteId={inviteId.toLowerCase()} mode="zone" unavailable />}
    </main>
  );
}
