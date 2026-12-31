// Keeps what was loaded last on this device, to show while the server can't
// be reached. Logging out clears it.

import type { Goal, PlanWeek, User, Workout } from "@/lib/types";

export type LastLoaded = {
  // When it was loaded, as an ISO date and time.
  at: string;
  user: User;
  workouts: Workout[];
  goals: Goal[];
};

const DATA = "argo_last_data";
const PLANS = "argo_last_plans:";

// Storage can be turned off or full. The app works without it.
function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export function readLast(): LastLoaded | null {
  return read<LastLoaded>(DATA);
}

export function writeLast(data: Omit<LastLoaded, "at">) {
  write(DATA, { at: new Date().toISOString(), ...data });
}

// Only the last ones for each number of weeks, which is enough for Today, and
// for the month and the week that were open.
export function readLastPlans(start: string, count: number): PlanWeek[] | null {
  const weeks = read<PlanWeek[]>(PLANS + count);
  return weeks?.[0]?.week_start === start ? weeks : null;
}

export function writeLastPlans(weeks: PlanWeek[]) {
  write(PLANS + weeks.length, weeks);
}

export function clearLast() {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key === DATA || key.startsWith(PLANS)) localStorage.removeItem(key);
    }
  } catch {}
}
