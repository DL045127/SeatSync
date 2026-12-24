import { CreateTrip } from "../CreateTrip.tsx";
import { SessionView } from "../organizer/SessionView.tsx";

export default function CreatePage() {
  return <SessionView><main id="main-content"><CreateTrip /></main></SessionView>;
}
