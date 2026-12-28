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
  usual: "is the usual one for this type",
};

const ANSWERS: [EstimateAnswer, string][] = [
  ["easier", "Easier"],
  ["right", "About right"],
  ["harder", "Harder"],
];

// Under a workout from the last week: what its estimated RPE rests on, and one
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
    <div className="flex flex-wrap items-center gap-x-3 text-sm text-muted">
      <span>Estimate {SOURCES[workout.estimated_from]}. It felt:</span>
      <div role="group" aria-label="How it felt" className="-ml-2 flex">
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
              className={`min-h-11 cursor-pointer px-2 font-semibold ${
                chosen ? "text-primary underline underline-offset-4" : ""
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
