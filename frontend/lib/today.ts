// What the Today screen says about a day and a week of the plan.

import { effortOf, workoutLoad } from "@/lib/training";
import type {
  PlanWeek,
  PlannedWorkout,
  Preferences,
  TeamSession,
  Workout,
} from "@/lib/types";
import { formatDistance, formatDuration, unitFor } from "@/lib/units";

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
  // What a practice or race is called, if it has a name of its own.
  title: string | null;
  // Short, like "50 min".
  detail: string;
  // From 1 to 10. Null if it isn't known.
  rpe: number | null;
  // Null for a session with no set length, or a distance that isn't set.
  minutes: number | null;
  // "06:00", or null if it isn't known.
  start: string | null;
  meters: number | null;
  // The logged workout that did it.
  workoutId: number | null;
  done: boolean;
};

// Their names already say that they're rows.
const ROWS_BY_NAME = ["king_rat", "five_hundreds", "twenty_forties", "thirties"];

export function plannedName(workout: PlannedWorkout): string {
  if (["own", "rest", ...ROWS_BY_NAME].includes(workout.slot)) {
    return workout.title;
  }
  if (workout.workout_type === "lifting") return workout.title;
  if (workout.slot === "easy") return `Easy ${nounFor(workout.workout_type)}`;
  if (workout.slot === "long") return `Long ${nounFor(workout.workout_type)}`;
  return `${workout.title}, ${workout.workout_type}`;
}

export function practiceSession(session: TeamSession): Session {
  return {
    key: `team ${session.id}`,
    type: session.workout_type,
    name:
      session.title ||
      `${session.is_own ? "Your" : "Team"} ${nounFor(session.workout_type)}`,
    title: session.title,
    detail: [
      session.start_time && formatClock(session.start_time),
      session.minutes && formatDuration(session.minutes),
    ]
      .filter(Boolean)
      .join(" · "),
    rpe: session.rpe,
    minutes: session.minutes,
    start: session.start_time ?? null,
    meters: null,
    workoutId: session.workout_id,
    done: session.workout_id !== null,
  };
}

export function suggestedSession(workout: PlannedWorkout): Session {
  return {
    key: `planned ${workout.id}`,
    type: workout.workout_type,
    name: plannedName(workout),
    title: null,
    detail: [
      workout.start_time && formatClock(workout.start_time),
      formatDuration(workout.minutes),
    ]
      .filter(Boolean)
      .join(" · "),
    rpe: workout.rpe,
    minutes: workout.minutes,
    start: workout.start_time ?? null,
    meters: workout.distance_meters,
    workoutId: workout.workout_id,
    done: workout.workout_id !== null,
  };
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
        title: event.title,
        detail: event.distance_meters
          ? formatDistance(
              event.distance_meters,
              unitFor(event.sport, preferences)
            )
          : "",
        rpe: null,
        minutes: event.target_minutes,
        start: null,
        meters: event.distance_meters,
        workoutId: event.workout_id,
        done: event.workout_id !== null,
      })),
    ...plan.team
      .filter((s) => s.session_date === day && s.workout_type !== "off")
      .map(practiceSession),
    ...plan.workouts
      .filter(
        (w) => w.planned_date === day && w.workout_type !== "off" && !w.paused
      )
      .map(suggestedSession),
  ].sort((a, b) => byStart(a.start, b.start));
}

// Earlier first. Without a time it stays below the ones that have one.
export function byStart(a?: string | null, b?: string | null): number {
  return (a ?? "99").localeCompare(b ?? "99");
}

// Less than this between lifting and endurance work got in the way of
// strength: https://pubmed.ncbi.nlm.nih.gov/25546450/
const HOURS_APART = 6;
const ENDURANCE = ["rowing", "running", "biking"];
// Nobody wants to start a second session outside these, in minutes.
const DAY_START = 6 * 60;
const DAY_END = 20 * 60;
const USUAL_MINUTES = 90;

const toMinutes = (clock: string) =>
  Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
const toClock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

// "6:00 AM", or "06:00" where that's usual.
export function formatClock(clock: string): string {
  return new Date(toMinutes(clock) * 60_000).toLocaleTimeString(undefined, {
    timeZone: "UTC",
    hour: "numeric",
    minute: "2-digit",
  });
}

// When to do a workout that shares its day with a lift, or a lift that shares
// it with something else. Null if there's nothing to say.
export function timingOf(workout: PlannedWorkout, plan: PlanWeek): string | null {
  const lifting = workout.workout_type === "lifting";
  if (!lifting && !ENDURANCE.includes(workout.workout_type)) return null;
  const pairs = (type: string) =>
    lifting ? ENDURANCE.includes(type) : type === "lifting";
  const day = workout.planned_date;
  const other = [
    ...plan.team
      .filter((s) => s.session_date === day && pairs(s.workout_type))
      .map(practiceSession),
    // Of two suggestions, only the lift says it.
    ...plan.workouts
      .filter(
        (w) =>
          lifting && w.planned_date === day && !w.paused && pairs(w.workout_type)
      )
      .map(suggestedSession),
  ].sort((a, b) => (b.rpe ?? 5) - (a.rpe ?? 5))[0];
  if (!other) return null;

  const noun = `your ${nounFor(other.type)}`;
  const apart = HOURS_APART * 60;
  if (!other.start) {
    return `Leave ${HOURS_APART} hours between this and ${noun} if you can.`;
  }
  const start = toMinutes(other.start);
  const end = start + (other.minutes ?? USUAL_MINUTES);

  if (workout.start_time) {
    const mine = toMinutes(workout.start_time);
    const gap = Math.max(mine - end, start - mine - workout.minutes);
    if (gap >= apart) return null;
    if (gap < 0) return `This is at the same time as ${noun}.`;
    return `That's close to ${noun}. ${HOURS_APART} hours apart is better for your strength.`;
  }
  // To the next quarter of an hour.
  const after = Math.ceil((end + apart) / 15) * 15;
  if (after <= DAY_END) {
    return `Best from ${formatClock(toClock(after))}, ${HOURS_APART} hours after ${noun}.`;
  }
  const before = Math.floor((start - apart - workout.minutes) / 15) * 15;
  if (before >= DAY_START) {
    return `Best by ${formatClock(toClock(before))}, ${HOURS_APART} hours before ${noun}.`;
  }
  return `Do it as far from ${noun} as your day allows.`;
}

export type DoneWorkout = {
  workout: Workout;
  // What had been set for it. Null if nothing was.
  session: Session | null;
};

const SPORTS = ["rowing", "running", "biking"];

// Another sport stands in for the suggested one from this much of its time,
// so a jog to warm up doesn't.
const STANDS_IN = 0.5;

// What was done on a day, the biggest first, and what's still to do.
export function splitDay(
  sessions: Session[],
  workouts: Workout[],
  day: string
): { done: DoneWorkout[]; left: Session[] } {
  const done: DoneWorkout[] = [];
  let left: Session[] = [];
  for (const session of sessions) {
    const workout = workouts.find((w) => w.id === session.workoutId);
    if (workout) done.push({ workout, session });
    else left.push(session);
  }

  const matched = new Set(done.map((d) => d.workout.id));
  for (const workout of workouts) {
    if (workout.workout_date !== day || matched.has(workout.id)) continue;
    // Only suggestions can be swapped. A practice or a race is still on.
    const replaced = left.find(
      (s) =>
        !s.done &&
        s.key.startsWith("planned ") &&
        s.type !== workout.workout_type &&
        SPORTS.includes(s.type) &&
        SPORTS.includes(workout.workout_type) &&
        workout.duration_minutes >= (s.minutes ?? 0) * STANDS_IN
    );
    left = left.filter((s) => s !== replaced);
    done.push({ workout, session: replaced ?? null });
  }
  done.sort((a, b) => workoutLoad(b.workout) - workoutLoad(a.workout));
  return { done, left };
}

// "8,000 m row", or "Lift" without a distance. Only a race keeps its name.
export function doneName(
  { workout, session }: DoneWorkout,
  preferences: Preferences
): string {
  if (session?.key.startsWith("event ")) return session.name;
  const noun = nounFor(workout.workout_type);
  if (workout.distance_meters) {
    const unit = unitFor(workout.workout_type, preferences);
    return `${formatDistance(workout.distance_meters, unit)} ${noun}`;
  }
  return noun[0].toUpperCase() + noun.slice(1);
}

function isOff(planned: number | null, actual: number | null | undefined) {
  return !!planned && !!actual && Math.abs(actual - planned) > planned * 0.05;
}

// What had been planned, when something else was done or when it had a name.
export function plannedInstead(
  { workout, session }: DoneWorkout,
  preferences: Preferences
): string | null {
  if (!session) return null;
  const effort = effortOf(workout);
  const same =
    session.type === workout.workout_type &&
    !isOff(session.meters, workout.distance_meters) &&
    !isOff(session.minutes, workout.duration_minutes) &&
    !(session.rpe && effort && Math.abs(effort - session.rpe) > 1);
  const isEvent = session.key.startsWith("event ");
  if (same && (isEvent || !session.title)) return null;

  return [
    // A race has its name above the numbers already.
    !isEvent && session.name,
    session.meters &&
      formatDistance(session.meters, unitFor(session.type, preferences)),
    session.minutes && formatDuration(session.minutes),
    session.rpe && `RPE ${session.rpe}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

// "Easy day" and so on, by the hardest thing in it.
export function kindOfDay(sessions: Session[]): string {
  if (sessions.length === 0) return "Rest day";
  if (sessions.every((s) => s.type === "lifting")) return "Lifting day";
  const hardest = Math.max(...sessions.map((s) => s.rpe ?? 5));
  if (hardest >= 6) return "Hard day";
  return hardest > 4 ? "Medium day" : "Easy day";
}

export type WeekProgress = {
  doneMinutes: number;
  // Null until the week is planned or something is set in it.
  totalMinutes: number | null;
  counts: { type: string; done: number; total: number }[];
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

  // What's paused isn't expected.
  const planned = plan.workouts.filter((w) => !w.paused);

  const types = new Map<string, { done: number; total: number }>();
  for (const session of [
    ...plan.events.map((e) => ({ ...e, workout_type: e.sport })),
    ...plan.team,
    ...planned,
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
    planned.reduce((sum, w) => sum + w.minutes, 0);

  return {
    doneMinutes: logged.reduce((sum, w) => sum + w.duration_minutes, 0),
    totalMinutes: total ? total + extra : null,
    counts: [...types].map(([type, count]) => ({ type, ...count })),
  };
}

// Minutes as "5h 55m".
export function formatHours(minutes: number): string {
  const rounded = Math.round(minutes);
  const hours = Math.floor(rounded / 60);
  const rest = rounded % 60;
  if (!hours) return `${rest}m`;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}
