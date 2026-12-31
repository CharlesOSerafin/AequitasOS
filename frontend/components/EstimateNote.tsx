"use client";

import { useState } from "react";
import { useAppData } from "@/components/AppData";
import { isRecent } from "@/lib/training";
import type { EstimateAnswer, EstimateSource, Workout } from "@/lib/types";

const SOURCES: Record<EstimateSource, string> = {
  pace: "from pace",
  heart_rate: "from heart rate",
  pace_heart_rate: "from pace and heart rate",
  sets: "from your sets",
  usual: "from the usual",
};

const ANSWERS: [EstimateAnswer, string][] = [
  ["easier", "Easier"],
  ["right", "About right"],
  ["harder", "Harder"],
];

// For a workout from the last week: what its estimated RPE rests on, and one
// tap to say how it really felt. Skipping it is fine.
export default function EstimateNote({ workout }: { workout: Workout }) {
  const { today, saveAnswer } = useAppData();
  const [saving, setSaving] = useState(false);

  if (
    !workout.estimated_rpe ||
    !workout.estimated_from ||
    !isRecent(workout.workout_date, today)
  ) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted">
      <span>RPE {SOURCES[workout.estimated_from]}</span>
      <div role="group" aria-label="How it felt" className="flex w-full gap-2">
        {ANSWERS.map(([answer, label]) => {
          const chosen = workout.estimate_answer === answer;
          return (
            <button
              key={answer}
              aria-pressed={chosen}
              disabled={saving}
              onClick={async () => {
                setSaving(true);
                await saveAnswer(workout.id, chosen ? null : answer);
                setSaving(false);
              }}
              className={`button flex-1 px-2 ${
                chosen ? "button-primary" : ""
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
