import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { deploymentEnvironment } from "../../deployment/config.ts";
import { trustedHostedAuthority } from "../../deployment/ingress.ts";
import { GuestInvitation } from "./GuestInvitation.tsx";

// The hosted profile and authority are checked when the invitation is opened.
export const dynamic = "force-dynamic";
export const metadata = { title: "Join a trip · GroupRide", referrer: "no-referrer", robots: { index: false } };

export default async function JoinPage() {
  if (deploymentEnvironment() !== "local" && !trustedHostedAuthority(await headers())) notFound();
  return <main className="page join-page" id="main-content" tabIndex={-1}><GuestInvitation /></main>;
}
