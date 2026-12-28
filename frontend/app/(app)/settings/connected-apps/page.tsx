import Concept2Card from "@/components/Concept2Card";
import GarminCard from "@/components/GarminCard";
import { Screen } from "@/components/settings/Screen";

export default function ConnectedAppsPage() {
  return (
    <Screen title="Connected apps">
      <Concept2Card />
      <GarminCard />
    </Screen>
  );
}
