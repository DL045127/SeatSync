import { CreateTrip } from "../CreateTrip.tsx";
import { SessionView } from "../organizer/SessionView.tsx";
import { tripCreationMode } from "../../deployment/config.ts";

export const dynamic = "force-dynamic";

export default function CreatePage() {
  return <SessionView><main id="main-content"><CreateTrip creationMode={tripCreationMode()} /></main></SessionView>;
}
