import { OrganizerHome } from "../organizer/OrganizerHome.tsx";
import { tripCreationMode } from "../../deployment/config.ts";

export const dynamic = "force-dynamic";

export default function MyTrips() {
  return <OrganizerHome tripsPage creationMode={tripCreationMode()} />;
}
