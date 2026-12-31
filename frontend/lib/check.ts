// Looks for typing mistakes in a workout before it's saved. These are
// questions, not rules: whoever typed it can save it anyway.

import type { Preferences, Workout, WorkoutInput } from "@/lib/types";
import {
  formatDistance,
  formatDuration,
  fromMeters,
  unitFor,
  type DistanceUnit,
} from "@/lib/units";

export type Doubt = {
  text: string;
  // What was probably meant, in meters.
  meters?: number;
};

// Meters a minute, wide enough for sprints and for intervals with long rests.
const SPEEDS: Record<string, [number, number]> = {
  rowing: [50, 420],
  running: [30, 600],
  biking: [50, 1200],
};

const LONG_MINUTES = 6 * 60;
const MOST_REPS = 100;
// Next to the heaviest set of the same exercise so far.
const HEAVIEST_JUMP = 1.5;

function sameWorkout(a: Workout, b: WorkoutInput): boolean {
  return (
    a.workout_type === b.workout_type &&
    a.workout_date === b.workout_date &&
    Math.abs(a.duration_minutes - b.duration_minutes) < 1 &&
    Math.abs((a.distance_meters ?? 0) - (b.distance_meters ?? 0)) <=
      0.01 * (b.distance_meters ?? 0)
  );
}

function typed(meters: number, unit: DistanceUnit): string {
  return `${Number(fromMeters(meters, unit).toFixed(3)).toLocaleString()} ${unit}`;
}

export function findDoubt(
  data: WorkoutInput,
  // Without the one that's being edited.
  others: Workout[],
  isNew: boolean,
  preferences: Preferences
): Doubt | null {
  const { workout_type: type, duration_minutes: minutes } = data;
  const meters = data.distance_meters;
  const range = SPEEDS[type];

  if (range && meters && minutes > 0) {
    const fits = (m: number) =>
      m / minutes >= range[0] && m / minutes <= range[1];
    if (!fits(meters)) {
      const unit = unitFor(type, preferences);
      // The wrong unit is more likely than a missing or extra zero.
      const meant = [1000, 1 / 1000, 10, 1 / 10]
        .map((factor) => meters * factor)
        .find(fits);
      return {
        text: `${typed(meters, unit)} in ${formatDuration(minutes)} doesn't look right.${
          meant ? "" : " Check the distance and the time."
        }`,
        meters: meant,
      };
    }
  }

  if (minutes > LONG_MINUTES) {
    return { text: `${formatDuration(minutes)} is ${(minutes / 60).toFixed(1)} hours. Is that right?` };
  }

  for (const set of data.sets ?? []) {
    if (set.reps > MOST_REPS) {
      return { text: `${set.reps} reps of ${set.exercise} is a lot. Is that right?` };
    }
    const best = Math.max(
      0,
      ...others
        .flatMap((w) => w.sets)
        .filter((s) => s.exercise.toLowerCase() === set.exercise.toLowerCase())
        .map((s) => s.weight_kg ?? 0)
    );
    if (best && set.weight_kg && set.weight_kg > best * HEAVIEST_JUMP) {
      return {
        text: `That's much more than your heaviest ${set.exercise} so far. Is the weight right?`,
      };
    }
  }

  if (isNew && others.some((w) => sameWorkout(w, data))) {
    return {
      text: `You already have this ${type} workout on that day${
        meters
          ? `, with ${formatDistance(meters, unitFor(type, preferences))}`
          : ""
      }.`,
    };
  }
  return null;
}

// Whether a save that got no answer went through after all.
export function isSaved(
  data: WorkoutInput,
  found: Workout[],
  newestBefore: number
): boolean {
  return found.some((w) => w.id > newestBefore && sameWorkout(w, data));
}
