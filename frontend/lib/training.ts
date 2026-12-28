// Date and training-load calculations for the dashboard.
// Dates are "YYYY-MM-DD" calendar days, so they never shift with time zones.

export type TrainingEntry = {
  workout_date: string;
  duration_minutes: number;
  distance_meters?: number | null;
  intensity_rpe?: number | null;
  estimated_rpe?: number | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;

export function toDateString(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

// Whole days since 1970-01-01.
function dayNumber(day: string): number {
  const [year, month, date] = day.split("-").map(Number);
  return Date.UTC(year, month - 1, date) / DAY_MS;
}

export function addDays(day: string, days: number): string {
  return new Date((dayNumber(day) + days) * DAY_MS).toISOString().slice(0, 10);
}

// The Monday of the week this day is in. Plans always run Monday to Sunday.
export function mondayOf(day: string): string {
  // Day 0 was a Thursday, 3 days after a Monday.
  return addDays(day, -((dayNumber(day) + 3) % 7));
}

// Leaves out the year when it's this year.
export function formatDate(day: string): string {
  const thisYear = day.startsWith(`${new Date().getFullYear()}-`);

  return new Date(dayNumber(day) * DAY_MS).toLocaleDateString(undefined, {
    timeZone: "UTC",
    weekday: "short",
    year: thisYear ? undefined : "numeric",
    month: "short",
    day: "numeric",
  });
}

// Whether a day is one of the last seven.
export function isRecent(day: string, today: string): boolean {
  if (!today) return false;
  const age = dayNumber(today) - dayNumber(day);
  return age >= 0 && age < 7;
}

// The typed RPE, or else the estimated one. Null if there's neither.
export function effortOf(workout: TrainingEntry): number | null {
  return workout.intensity_rpe || workout.estimated_rpe || null;
}

// Duration x RPE. A workout with no RPE counts as RPE 1.
export function workoutLoad(workout: TrainingEntry): number {
  return workout.duration_minutes * (effortOf(workout) ?? 1);
}

export type LoadSummary = {
  last7: number;
  // Average load per week over the last 28 days. Null until there are 28
  // days of history, because a shorter average would read too low.
  averageWeek: number | null;
  // How far the last 7 days sit above or below that average, in percent.
  changePercent: number | null;
  status: string;
};

export function summarizeLoad(
  workouts: TrainingEntry[],
  today: string
): LoadSummary {
  const now = dayNumber(today);
  let last7 = 0;
  let last28 = 0;
  let oldest = 0;

  for (const workout of workouts) {
    const age = now - dayNumber(workout.workout_date);
    if (age < 0) continue;
    oldest = Math.max(oldest, age);
    if (age < 7) last7 += workoutLoad(workout);
    if (age < 28) last28 += workoutLoad(workout);
  }

  if (oldest < 27) {
    return {
      last7,
      averageWeek: null,
      changePercent: null,
      status: "Needs 4 weeks of history",
    };
  }

  const averageWeek = last28 / 4;

  if (averageWeek === 0) {
    return {
      last7,
      averageWeek,
      changePercent: null,
      status: "No training in 28 days",
    };
  }

  const changePercent = (last7 / averageWeek - 1) * 100;
  const status =
    changePercent < -20
      ? "Lighter than usual"
      : changePercent > 30
        ? "Heavier than usual"
        : "About usual";

  return { last7, averageWeek, changePercent, status };
}

export type WeekTotal = { week: string; load: number; distanceMeters: number };

// Totals per week, oldest first and ending with this week.
// Weeks without training are included as zero.
export function weeklyTotals(
  workouts: TrainingEntry[],
  today: string,
  startDay: "monday" | "sunday" = "monday",
  maxWeeks = 12
): WeekTotal[] {
  const now = dayNumber(today);
  // Day 0 was a Thursday, 3 days after a Monday and 4 after a Sunday.
  const offset = startDay === "sunday" ? 4 : 3;
  const weekStart = (day: number) => day - ((day + offset) % 7);
  const past = workouts.filter((w) => dayNumber(w.workout_date) <= now);

  if (past.length === 0) return [];

  const thisWeek = weekStart(now);
  const firstWeek = Math.max(
    past.reduce(
      (min, w) => Math.min(min, weekStart(dayNumber(w.workout_date))),
      thisWeek
    ),
    thisWeek - 7 * (maxWeeks - 1)
  );

  const weeks: WeekTotal[] = [];
  for (let start = firstWeek; start <= thisWeek; start += 7) {
    const firstDay = new Date(start * DAY_MS);
    weeks.push({
      week: `${firstDay.getUTCMonth() + 1}/${firstDay.getUTCDate()}`,
      load: 0,
      distanceMeters: 0,
    });
  }

  for (const workout of past) {
    const index = (weekStart(dayNumber(workout.workout_date)) - firstWeek) / 7;
    if (index < 0) continue;
    weeks[index].load += workoutLoad(workout);
    weeks[index].distanceMeters += workout.distance_meters || 0;
  }

  return weeks;
}
