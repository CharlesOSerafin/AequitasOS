import Concept2Card from "@/components/Concept2Card";
import GarminCard from "@/components/GarminCard";
import StravaCard from "@/components/StravaCard";
import { Screen } from "@/components/settings/Screen";

export default function ConnectedAppsPage() {
  return (
    <Screen title="Connected apps">
      <Concept2Card />
      <GarminCard />
      <StravaCard />
    </Screen>
  );
}
