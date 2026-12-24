import { OrganizerHome } from "./organizer/OrganizerHome.tsx";
import { addressProvider } from "../locations/config.ts";

export const dynamic = "force-dynamic";

export default function Home() {
  return <OrganizerHome addressesEnabled={addressProvider() !== "off"} />;
}
