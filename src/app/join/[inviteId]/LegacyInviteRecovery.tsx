"use client";

import { usePathname } from "next/navigation";
import { JoinForm } from "./JoinForm.tsx";

export function LegacyInviteRecovery() {
  const inviteId = /^\/join\/([0-9a-f-]{36})\/?$/i.exec(usePathname())?.[1];
  return inviteId ? <JoinForm inviteId={inviteId.toLowerCase()} mode="zone" unavailable /> : null;
}
