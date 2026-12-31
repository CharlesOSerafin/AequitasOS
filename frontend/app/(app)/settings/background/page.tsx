import BackgroundSection from "@/components/BackgroundSection";
import TrainingWeekForm from "@/components/plan/TrainingWeekForm";
import UsualNumbers from "@/components/UsualNumbers";
import { Screen } from "@/components/settings/Screen";

export default function BackgroundPage() {
  return (
    <Screen title="Background">
      <UsualNumbers />
      <BackgroundSection />
      <TrainingWeekForm />
    </Screen>
  );
}
