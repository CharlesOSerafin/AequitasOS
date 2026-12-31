// Turns stored meters and minutes into what the user chose to see.
// Everything is saved in meters, so changing a preference changes no data.

import type { Preferences } from "@/lib/types";

export type DistanceUnit = "m" | "km" | "mi";

const METERS: Record<DistanceUnit, number> = { m: 1, km: 1000, mi: 1609.344 };

export const DEFAULT_PREFERENCES: Preferences = {
  rowing_unit: "m",
  running_unit: "mi",
  biking_unit: "mi",
  weight_unit: "kg",
  rowing_display: "pace",
  running_display: "pace",
  week_start: "monday",
};

// Each sport has its own unit. Anything else, or a mix of sports, goes by the
// one for running.
export function unitFor(
  workoutType: string | null | undefined,
  preferences: Preferences
): DistanceUnit {
  // A user kept on this device from before there were units for each sport has
  // none.
  const { rowing_unit, running_unit, biking_unit } = {
    ...DEFAULT_PREFERENCES,
    ...preferences,
  };
  if (workoutType === "rowing") return rowing_unit;
  return workoutType === "biking" ? biking_unit : running_unit;
}

export function fromMeters(meters: number, unit: DistanceUnit): number {
  return meters / METERS[unit];
}

// Rounded to 10 cm, so 6.2 miles isn't saved with a long tail of digits.
export function toMeters(value: number, unit: DistanceUnit): number {
  return Math.round(value * METERS[unit] * 10) / 10;
}

export function formatDistance(
  meters: number,
  unit: DistanceUnit,
  maximumFractionDigits = unit === "m" ? 0 : 2
): string {
  const value = fromMeters(meters, unit);
  return `${value.toLocaleString(undefined, { maximumFractionDigits })} ${unit}`;
}

// Seconds as "m:ss" or, with one decimal, "m:ss.s".
function formatSeconds(seconds: number, decimals: 0 | 1): string {
  // Round first, so that 119.97 becomes 2:00.0 and not 1:60.0.
  const rounded = Number(seconds.toFixed(decimals));
  const minutes = Math.floor(rounded / 60);
  const rest = (rounded - minutes * 60).toFixed(decimals);
  return `${minutes}:${rest.padStart(decimals ? 4 : 2, "0")}`;
}

// Minutes as "m:ss" or "h:mm:ss", or with one decimal, "m:ss.s".
export function formatTime(minutes: number, decimals: 0 | 1 = 0): string {
  const seconds = Number((minutes * 60).toFixed(decimals));
  const hours = Math.floor(seconds / 3600);
  const rest = formatSeconds(seconds % 3600, decimals);
  return hours ? `${hours}:${rest.padStart(decimals ? 7 : 5, "0")}` : rest;
}

// "50 min", or "29:29" when there are seconds.
export function formatDuration(minutes: number): string {
  const seconds = Math.round(minutes * 60);
  return seconds % 60 ? formatTime(minutes) : `${seconds / 60} min`;
}

// The minutes in "m:ss" or "h:mm:ss", or null if it's neither.
export function readTime(text: string): number | null {
  const found = text.trim().match(/^(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)$/);
  if (!found) return null;
  const [, hours, minutes, seconds] = found;
  if (hours && Number(minutes) > 59) return null;
  return Number(hours ?? 0) * 60 + Number(minutes) + Number(seconds) / 60 || null;
}

// The meters one pace is for: 500 m in rowing whatever its unit, as on an erg,
// and a km or mile in running.
export function paceMeters(sport: string, preferences: Preferences) {
  return sport === "rowing" ? 500 : METERS[unitFor(sport, preferences)];
}

// Meters per minute as "2:30.0" for rowing or "5:30" for running.
export function formatPace(
  speed: number,
  sport: string,
  preferences: Preferences,
  decimals: 0 | 1 = sport === "rowing" ? 1 : 0
): string {
  const seconds = (paceMeters(sport, preferences) * 60) / speed;
  return formatSeconds(seconds, decimals);
}

// Meters per minute from a pace like "2:15" or "2:15.5". Null if it isn't one.
export function readPace(
  text: string,
  sport: string,
  preferences: Preferences
): number | null {
  const found = text.trim().match(/^(\d{1,2}):([0-5]\d(?:\.\d)?)$/);
  if (!found) return null;
  const seconds = Number(found[1]) * 60 + Number(found[2]);
  return seconds ? (paceMeters(sport, preferences) * 60) / seconds : null;
}

// How fast a workout was, the way its sport shows it. Null if the sport has
// no usual measure or the distance is missing.
export function workoutSpeed(
  workout: {
    workout_type: string;
    duration_minutes: number;
    distance_meters?: number | null;
  },
  preferences: Preferences
): { label: string; value: string } | null {
  const meters = workout.distance_meters;
  if (!meters) return null;

  const secondsPerMeter = (workout.duration_minutes * 60) / meters;
  const unit = unitFor(workout.workout_type, preferences);
  const speed = {
    label: "Speed",
    value: `${(3600 / secondsPerMeter / METERS[unit]).toFixed(1)} ${unit === "mi" ? "mph" : "km/h"}`,
  };

  switch (workout.workout_type) {
    case "rowing":
      return preferences.rowing_display === "watts"
        ? // Concept2's formula for its ergs.
          { label: "Power", value: `${(2.8 / secondsPerMeter ** 3).toFixed(0)} W` }
        : {
            label: "Pace",
            value: `${formatSeconds(secondsPerMeter * 500, 1)} /500m`,
          };
    case "running":
      return preferences.running_display === "speed"
        ? speed
        : {
            label: "Pace",
            value: `${formatSeconds(secondsPerMeter * METERS[unit], 0)} /${unit}`,
          };
    case "biking":
      return speed;
    default:
      return null;
  }
}
