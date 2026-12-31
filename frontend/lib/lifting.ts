// Sets, reps and weights. Weights are saved in kilograms, so switching to
// pounds changes no data.

import type { LiftingSet, Preferences, Workout } from "@/lib/types";

type WeightUnit = Preferences["weight_unit"];

export const KG_PER_LB = 0.45359237;

const perUnit = (unit: WeightUnit) => (unit === "lb" ? KG_PER_LB : 1);

export function fromKg(kg: number, unit: WeightUnit): number {
  return Number((kg / perUnit(unit)).toFixed(2));
}

export function toKg(value: number, unit: WeightUnit): number {
  return Number((value * perUnit(unit)).toFixed(4));
}

export function formatWeight(kg: number, unit: WeightUnit): string {
  return `${fromKg(kg, unit).toLocaleString(undefined, { maximumFractionDigits: 2 })} ${unit}`;
}

// Suggested before the user has logged anything of their own.
const COMMON_EXERCISES = [
  "Back squat",
  "Front squat",
  "Deadlift",
  "Romanian deadlift",
  "Power clean",
  "Bench press",
  "Overhead press",
  "Bench pull",
  "Bent-over row",
  "Lat pulldown",
  "Pull-up",
  "Push-up",
  "Dip",
  "Leg press",
  "Lunge",
  "Hip thrust",
  "Biceps curl",
  "Triceps extension",
];

// "Bench press" and "bench press" are the same exercise.
const exerciseKey = (name: string) =>
  name.trim().replace(/\s+/g, " ").toLowerCase();

export type ExerciseSets = {
  exercise: string;
  sets: { reps: number; weight_kg: number | null }[];
};

// Puts sets of the same exercise that follow each other together.
export function groupSets(sets: LiftingSet[]): ExerciseSets[] {
  const groups: ExerciseSets[] = [];
  for (const { exercise, ...set } of sets) {
    const last = groups[groups.length - 1];
    if (last && exerciseKey(last.exercise) === exerciseKey(exercise)) {
      last.sets.push(set);
    } else {
      groups.push({ exercise, sets: [set] });
    }
  }
  return groups;
}

// "3 × 5 at 80 kg, 1 × 3 at 85 kg". Equal sets in a row are counted together.
export function describeSets(sets: ExerciseSets["sets"], unit: WeightUnit): string {
  const runs: { count: number; reps: number; weight_kg: number | null }[] = [];
  for (const set of sets) {
    const last = runs[runs.length - 1];
    if (last && last.reps === set.reps && last.weight_kg === set.weight_kg) {
      last.count += 1;
    } else {
      runs.push({ count: 1, ...set });
    }
  }
  return runs
    .map(
      ({ count, reps, weight_kg }) =>
        `${count} × ${reps}${weight_kg ? ` at ${formatWeight(weight_kg, unit)}` : ""}`
    )
    .join(", ");
}

// The user's own exercises, latest first, then common ones.
export function exerciseNames(workouts: Workout[]): string[] {
  const names = new Map<string, string>();
  const own = workouts.flatMap((w) => w.sets.map((set) => set.exercise));
  for (const name of [...own, ...COMMON_EXERCISES]) {
    if (!names.has(exerciseKey(name))) names.set(exerciseKey(name), name);
  }
  return [...names.values()];
}

// The way this exercise was spelled before, so its history stays under one name.
export function knownName(workouts: Workout[], name: string): string {
  const key = exerciseKey(name);
  return exerciseNames(workouts).find((n) => exerciseKey(n) === key) ?? name;
}

// How the exercise was done the last time before this workout. Expects the
// newest workout first.
export function lastTime(
  workouts: Workout[],
  exercise: string,
  day: string,
  exceptId?: number
): { day: string; sets: ExerciseSets["sets"] } | null {
  const key = exerciseKey(exercise);
  if (!key) return null;

  for (const workout of workouts) {
    if (workout.id === exceptId || workout.workout_date > day) continue;
    const sets = workout.sets
      .filter((set) => exerciseKey(set.exercise) === key)
      .map(({ reps, weight_kg }) => ({ reps, weight_kg }));
    if (sets.length > 0) return { day: workout.workout_date, sets };
  }
  return null;
}

// Epley's formula. It gets unreliable with many reps, so there's no estimate
// past 12.
function estimateOneRepMax(set: LiftingSet): number | null {
  if (!set.weight_kg || set.reps > 12) return null;
  return set.reps === 1 ? set.weight_kg : set.weight_kg * (1 + set.reps / 30);
}

export type BestLift = {
  exercise: string;
  // The heaviest set, or the one with the most reps if weights are equal or
  // there's only body weight.
  best: string;
  day: string;
  oneRepMax: string | null;
};

// The best of every exercise, the most recently trained first.
export function bestLifts(workouts: Workout[], unit: WeightUnit): BestLift[] {
  const bests = new Map<
    string,
    { exercise: string; set: LiftingSet; day: string; oneRepMax: number }
  >();

  for (const { sets, workout_date: day } of workouts) {
    for (const set of sets) {
      const key = exerciseKey(set.exercise);
      const oneRepMax = estimateOneRepMax(set) ?? 0;
      const current = bests.get(key);
      if (!current) {
        bests.set(key, { exercise: set.exercise, set, day, oneRepMax });
        continue;
      }
      current.oneRepMax = Math.max(current.oneRepMax, oneRepMax);
      const heavier = (set.weight_kg ?? 0) - (current.set.weight_kg ?? 0);
      // On a tie, the first day it was done counts. Workouts run backwards.
      if (heavier > 0 || (heavier === 0 && set.reps >= current.set.reps)) {
        current.set = set;
        current.day = day;
      }
    }
  }

  return [...bests.values()].map(({ exercise, set, day, oneRepMax }) => ({
    exercise,
    day,
    best: set.weight_kg
      ? `${formatWeight(set.weight_kg, unit)} × ${set.reps}`
      : `${set.reps} reps`,
    oneRepMax: oneRepMax
      ? `${Math.round(oneRepMax / perUnit(unit))} ${unit}`
      : null,
  }));
}
