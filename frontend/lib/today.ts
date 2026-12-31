// What the Today screen says about a day and a week of the plan.

import type {
  PlanWeek,
  PlannedWorkout,
  Preferences,
  Workout,
} from "@/lib/types";
import { formatDistance, unitFor } from "@/lib/units";

const NOUNS: Record<string, string> = {
  rowing: "row",
  running: "run",
  biking: "ride",
  lifting: "lift",
};

function nounFor(type: string): string {
  return NOUNS[type] ?? type;
}

export type Session = {
  key: string;
  type: string;
  name: string;
  detail: string;
  // From 1 to 10. Null if it isn't known.
  rpe: number | null;
  done: boolean;
};

export function plannedName(workout: PlannedWorkout): string {
  if (workout.workout_type === "lifting") return workout.title;
  if (workout.slot === "easy") return `Easy ${nounFor(workout.workout_type)}`;
  return `${workout.title}, ${workout.workout_type}`;
}

// Everything set for a day, the user's own days off left out.
export function sessionsFor(
  plan: PlanWeek,
  day: string,
  preferences: Preferences
): Session[] {
  return [
    ...plan.events
      .filter((event) => event.event_date === day)
      .map((event) => ({
        key: `event ${event.id}`,
        type: event.sport,
        name: event.title,
        detail: event.distance_meters
          ? formatDistance(
              event.distance_meters,
              unitFor(event.sport, preferences)
            )
          : "",
        rpe: null,
        done: event.workout_id !== null,
      })),
    ...plan.team
      .filter((s) => s.session_date === day && s.workout_type !== "off")
      .map((session) => ({
        key: `team ${session.id}`,
        type: session.workout_type,
        name:
          session.title ||
          `${session.is_own ? "Your" : "Team"} ${nounFor(session.workout_type)}`,
        detail: session.minutes ? `${session.minutes} min` : "",
        rpe: session.rpe,
        done: session.workout_id !== null,
      })),
    ...plan.workouts
      .filter((workout) => workout.planned_date === day)
      .map((workout) => ({
        key: `planned ${workout.id}`,
        type: workout.workout_type,
        name: plannedName(workout),
        detail: `${workout.minutes} min`,
        rpe: workout.rpe,
        done: workout.workout_id !== null,
      })),
  ];
}

// "an easy day" and so on, by the hardest thing in it.
export function kindOfDay(sessions: Session[]): string {
  if (sessions.length === 0) return "a rest day";
  if (sessions.every((s) => s.type === "lifting")) return "a lifting day";
  const hardest = Math.max(...sessions.map((s) => s.rpe ?? 5));
  if (hardest >= 6) return "a hard day";
  return hardest > 4 ? "a medium day" : "an easy day";
}

export type WeekProgress = {
  doneMinutes: number;
  // Null until the week is planned or something is set in it.
  totalMinutes: number | null;
  // "1 of 4 rows" for every type.
  counts: string[];
};

export function weekProgress(plan: PlanWeek, workouts: Workout[]): WeekProgress {
  const end = new Date(`${plan.week_start}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + 7);
  const next = end.toISOString().slice(0, 10);
  const logged = workouts.filter(
    (w) => w.workout_date >= plan.week_start && w.workout_date < next
  );

  // A workout that nothing had planned adds to what's done and to the whole,
  // or the week could look finished while planned ones are left.
  const matched = new Set(
    [...plan.events, ...plan.team, ...plan.workouts].map((s) => s.workout_id)
  );
  const unplanned = logged.filter((w) => !matched.has(w.id));
  const extra = unplanned.reduce((sum, w) => sum + w.duration_minutes, 0);

  const types = new Map<string, { done: number; total: number }>();
  for (const session of [
    ...plan.events.map((e) => ({ ...e, workout_type: e.sport })),
    ...plan.team,
    ...plan.workouts,
    ...unplanned.map((w) => ({ workout_type: w.workout_type, workout_id: w.id })),
  ]) {
    if (session.workout_type === "off") continue;
    const count = types.get(session.workout_type) ?? { done: 0, total: 0 };
    count.total++;
    if (session.workout_id !== null) count.done++;
    types.set(session.workout_type, count);
  }

  const total =
    plan.team_minutes +
    plan.event_minutes +
    plan.workouts.reduce((sum, w) => sum + w.minutes, 0);

  return {
    doneMinutes: logged.reduce((sum, w) => sum + w.duration_minutes, 0),
    totalMinutes: total ? total + extra : null,
    counts: [...types].map(
      ([type, { done, total }]) =>
        `${done} of ${total} ${nounFor(type)}${total === 1 || !(type in NOUNS) ? "" : "s"}`
    ),
  };
}

// Minutes as "5 h 55 min".
export function formatHours(minutes: number): string {
  const rounded = Math.round(minutes);
  const hours = Math.floor(rounded / 60);
  const rest = rounded % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}
