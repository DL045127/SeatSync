"use client";

import { usePathname } from "next/navigation";

export function SkipLink() {
  const path = usePathname();
  if (path === "/join" || path.startsWith("/join/")) {
    // Invite and registration links use the fragment as a credential.
    return <button type="button" className="skip-link" onClick={() => document.getElementById("main-content")?.focus()}>
      Skip to main content
    </button>;
  }
  return <a className="skip-link" href="#main-content">Skip to main content</a>;
}
