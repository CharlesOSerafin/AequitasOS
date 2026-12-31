// Finds workouts by anything that's shown about them.

import type { Preferences, Workout } from "@/lib/types";
import { formatDistance, unitFor } from "@/lib/units";

function textOf(workout: Workout, preferences: Preferences): string {
  const day = new Date(`${workout.workout_date}T00:00:00Z`).toLocaleDateString(
    "en-US",
    {
      timeZone: "UTC",
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    }
  );
  return [
    workout.workout_type,
    day,
    workout.workout_date,
    workout.notes,
    workout.distance_meters &&
      formatDistance(
        workout.distance_meters,
        unitFor(workout.workout_type, preferences)
      ),
    ...workout.sets.map((set) => set.exercise),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

// "2k", "5km" and "2000m" in meters. Null if it isn't a distance.
function metersIn(word: string): number | null {
  const found = word.match(/^(\d+(?:\.\d+)?)(km?|mi|m)?$/);
  if (!found) return null;
  const value = Number(found[1]);
  if (found[2]?.startsWith("k")) return value * 1000;
  if (found[2] === "mi") return value * 1609.344;
  // A small number on its own is more likely a day.
  return found[2] || value >= 100 ? value : null;
}

// Every word has to be somewhere in the workout.
export function searchWorkouts(
  workouts: Workout[],
  query: string,
  type: string,
  preferences: Preferences
): Workout[] {
  const words = query
    .toLowerCase()
    // "2,000 m" and "2 km" are one word each.
    .replace(/(\d),(?=\d{3})/g, "$1")
    .replace(/(\d)\s+(km|mi|m|k)\b/g, "$1$2")
    .split(/[\s,]+/)
    .filter(Boolean);

  return workouts.filter((workout) => {
    if (type && workout.workout_type !== type) return false;
    if (words.length === 0) return true;
    const text = textOf(workout, preferences);
    return words.every((word) => {
      const meters = metersIn(word);
      // Ergs and watches overshoot a little.
      if (meters && workout.distance_meters) {
        if (Math.abs(workout.distance_meters - meters) <= meters * 0.01) return true;
      }
      // Numbers have to match whole, or "2" would find every year.
      return /^\d+$/.test(word)
        ? text.split(/[^\d]+/).includes(word)
        : text.includes(word);
    });
  });
}
