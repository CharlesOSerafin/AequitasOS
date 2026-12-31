"use client";

import { useAppData } from "@/components/AppData";
import Figure from "@/components/Figure";
import { describeSets, groupSets } from "@/lib/lifting";
import { effortOf } from "@/lib/training";
import { formatDistance, formatDuration, unitFor, workoutSpeed } from "@/lib/units";
import type { Workout } from "@/lib/types";

// "2:30.0 /500m" as a number and its unit.
function split(text: string) {
  const [value, unit] = text.split(" ");
  return { value, unit };
}

// What a logged workout came to: distance, pace, time and RPE.
export function WorkoutFigures({
  workout,
  named = false,
}: {
  workout: Workout;
  // Whether the distance is in the name above already.
  named?: boolean;
}) {
  const { preferences } = useAppData();
  const speed = workoutSpeed(workout, preferences);
  const effort = effortOf(workout);
  const distance =
    workout.distance_meters &&
    formatDistance(
      workout.distance_meters,
      unitFor(workout.workout_type, preferences)
    );

  return (
    <dl className="flex flex-wrap gap-x-6 gap-y-2">
      {distance && !named && <Figure label="Distance" {...split(distance)} />}
      {speed && <Figure label={speed.label} {...split(speed.value)} />}
      <Figure label="Time" {...split(formatDuration(workout.duration_minutes))} />
      {effort && (
        <Figure
          label={workout.intensity_rpe ? "RPE" : "Est. RPE"}
          value={String(effort)}
        />
      )}
    </dl>
  );
}

// The exercises of a lift, a line each.
export function WorkoutSets({
  workout,
}: {
  workout: Pick<Workout, "sets">;
}) {
  const { preferences } = useAppData();
  if (workout.sets.length === 0) return null;

  return (
    <ul className="text-sm">
      {groupSets(workout.sets).map(({ exercise, sets }, index) => (
        <li key={index} className="break-words">
          <span className="font-semibold">{exercise}</span>{" "}
          {describeSets(sets, preferences.weight_unit)}
        </li>
      ))}
    </ul>
  );
}
