export type User = {
  email: string;
  first_name?: string;
};

export type Workout = {
  id: number;
  workout_type: string;
  duration_minutes: number;
  distance_meters?: number | null;
  intensity_rpe?: number | null;
  notes?: string | null;
  workout_date: string;
  created_at: string;
};

export type WorkoutInput = {
  workout_type: string;
  duration_minutes: number;
  distance_meters?: number;
  intensity_rpe?: number;
  notes?: string;
  workout_date?: string;
};

export type Goal = {
  id: number;
  goal_type: string;
  title: string;
  target_value: number;
  current_value: number;
  unit: string;
  tracking: "manual" | "auto";
  workout_type?: string | null;
  start_date?: string | null;
  created_at: string;
};

export type GoalInput = {
  goal_type: string;
  title: string;
  target_value: number;
  current_value?: number;
  unit: string;
  tracking: "manual" | "auto";
  workout_type?: string;
  start_date?: string;
};

export type GoalChanges = {
  title?: string;
  target_value?: number;
  current_value?: number;
  unit?: string;
  start_date?: string;
};

export const WORKOUT_TYPES = [
  "rowing",
  "running",
  "biking",
  "lifting",
  "recovery",
];

// Goal types that can be filled in from logged workouts, and their unit.
export const AUTO_TRACK_UNITS: Record<string, string> = {
  distance: "meters",
  time: "minutes",
  load: "load",
};
