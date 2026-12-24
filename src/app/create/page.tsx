import { CreateTrip } from "../CreateTrip.tsx";
import { SessionView } from "../organizer/SessionView.tsx";
import { addressProvider } from "../../locations/config.ts";

export const dynamic = "force-dynamic";

export default function CreatePage() {
  return <SessionView><main id="main-content"><CreateTrip addressesEnabled={addressProvider() !== "off"} /></main></SessionView>;
}
