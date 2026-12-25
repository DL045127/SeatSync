import { deploymentEnvironment } from "../../../deployment/config.ts";
import { LegacyInviteRecovery } from "./LegacyInviteRecovery.tsx";

export default function InviteNotFound() {
  return (
    <main className="page join-page" id="main-content" tabIndex={-1}>
      <h1>Trip invitation unavailable</h1>
      {deploymentEnvironment() === "local" && <LegacyInviteRecovery />}
    </main>
  );
}
