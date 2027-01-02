// How numbers are shown. What's saved doesn't depend on these.
export type Preferences = {
  rowing_unit: "m" | "km" | "mi";
  running_unit: "km" | "mi";
  biking_unit: "km" | "mi";
  weight_unit: "kg" | "lb";
  rowing_display: "pace" | "watts";
  running_display: "pace" | "speed";
  week_start: "monday" | "sunday";
};

// What RPE estimates start from. The first four are null until the user fills
// them in. The heart rates are optional.
export type EffortProfile = {
  birth_year: number | null;
  sex: "male" | "female" | null;
  weight_kg: number | null;
  fitness_level: "low" | "average" | "good" | "excellent" | null;
  max_heart_rate: number | null;
  resting_heart_rate: number | null;
};

// The heart rates that estimates use now, and where each came from.
export type HeartRates = {
  max: number | null;
  max_from: "typed" | "recorded" | "age" | null;
  resting: number | null;
  resting_from: "typed" | "garmin" | null;
};

// What the weekly plan starts from. Hours include team practices.
export type TrainingWeek = {
  weekly_hours: number | null;
  max_weekly_hours: number | null;
  // The shortest easy row to propose.
  easy_row_meters: number | null;
  // Weekdays the app may use, 0 for Monday. Null for all of them.
  free_days: number[] | null;
  // The Monday the four week pattern counts from.
  plan_start: string | null;
};

export type User = Preferences & EffortProfile & TrainingWeek & {
  email: string;
  first_name: string | null;
  last_name: string | null;
  created_at: string | null;
};

// imported: came from Concept2. matched: logged by hand, and also there.
// queued: waiting to be sent. sent: sent there. refused: not accepted.
export type Concept2WorkoutStatus =
  | "imported"
  | "matched"
  | "queued"
  | "sent"
  | "refused";

export type Concept2Status = {
  connected: boolean;
  // False until the server's owner has Concept2's approval to send rows.
  sending_allowed: boolean;
  // Rows are only sent once this is set.
  weight_class: "H" | "L" | null;
  last_synced_at: string | null;
  error: string | null;
  // Whether this request changed any workouts.
  changed: boolean;
};

export type GarminStatus = {
  connected: boolean;
  last_synced_at: string | null;
  error: string | null;
  // Whether this request changed any workouts.
  changed: boolean;
};

// One activity in a Strava file, and what importing it would do.
export type StravaItem = {
  activity_id: number;
  // new: would be added. here: is here already. unclear: the user decides.
  status: "new" | "here" | "unclear";
  // Why it's unclear.
  reasons: ("same_day" | "next_day" | "repeated" | "too_fast")[];
  name: string;
  workout_type: string;
  workout_date: string;
  duration_minutes: number;
  distance_meters: number | null;
  // The workout it is, or might be.
  workout: {
    workout_date: string;
    duration_minutes: number;
    distance_meters: number | null;
  } | null;
};

export type StravaReview = {
  items: StravaItem[];
  // How many there are of each type the app doesn't log.
  left_out: Record<string, number>;
  // How many had no usable time or date.
  unreadable: number;
};

export type EstimateSource =
  | "pace"
  | "heart_rate"
  | "pace_heart_rate"
  | "sets"
  | "usual";

export type EstimateAnswer = "easier" | "right" | "harder";

export type LiftingSet = {
  exercise: string;
  reps: number;
  // Null for body weight only.
  weight_kg: number | null;
};

export type Workout = {
  id: number;
  workout_type: string;
  duration_minutes: number;
  distance_meters?: number | null;
  // What the user typed.
  intensity_rpe?: number | null;
  // The app's guess, only when nothing was typed.
  estimated_rpe?: number | null;
  // What the guess rests on. "usual" is no more than the type of workout.
  estimated_from?: EstimateSource | null;
  // How it felt next to the guess, if the user said.
  estimate_answer?: EstimateAnswer | null;
  notes?: string | null;
  workout_date: string;
  concept2_status?: Concept2WorkoutStatus | null;
  // imported: came from Garmin. matched: was already here, and also in Garmin.
  garmin_status?: "imported" | "matched" | null;
  // imported: came from a Strava file. matched: was already here, and also in it.
  strava_status?: "imported" | "matched" | null;
  created_at: string;
  // In the order they were done. Empty for anything but lifting.
  sets: LiftingSet[];
};

export type WorkoutInput = {
  workout_type: string;
  duration_minutes: number;
  distance_meters?: number;
  intensity_rpe?: number;
  notes?: string;
  workout_date?: string;
  send_to_concept2?: boolean;
  sets?: LiftingSet[];
};

// A practice or workout that's already decided. "off" is a day the team rests.
export type TeamSession = {
  id: number;
  session_date: string;
  workout_type: string;
  title: string | null;
  // Null when the schedule doesn't say.
  minutes: number | null;
  rpe: number | null;
  // "06:00", or null if it isn't known.
  start_time: string | null;
  // Set by the user for themselves, and not by the team.
  is_own: boolean;
  // The logged workout that did it.
  workout_id: number | null;
};

export type TeamSessionInput = Omit<TeamSession, "id" | "workout_id">;

export type PlannedWorkout = {
  id: number;
  planned_date: string;
  // When the user wants to do it, like "16:30".
  start_time: string | null;
  workout_type: string;
  slot: string;
  title: string;
  detail: string | null;
  // For a lift. A weight is null while the app doesn't know a good one.
  sets: LiftingSet[];
  // Whether the user changed it, so it can be put back.
  changed: boolean;
  can_ease: boolean;
  can_harden: boolean;
  // Whether there's an easy version for a rough day, and a short one.
  has_easy: boolean;
  has_short: boolean;
  // Stopped for pain or illness.
  paused: boolean;
  // What to know about the change.
  warning: string | null;
  why: string;
  source: string;
  minutes: number;
  distance_meters: number | null;
  rpe: number;
  // Meters per minute. For intervals, of the hard parts.
  speed_low: number | null;
  speed_high: number | null;
  heart_rate_low: number | null;
  heart_rate_high: number | null;
  // Strokes a minute, only for rows.
  stroke_rate_low: number | null;
  stroke_rate_high: number | null;
  workout_id: number | null;
};

export type RowingTestInput = {
  // See TESTS in lib/tests.ts.
  key: string;
  day: string;
  // Only the rowing, and all of the rest between pieces.
  minutes: number;
  rest_minutes: number | null;
};

// Has one of the ids: its own if it was typed, or that of its workout.
export type RowingTest = RowingTestInput & {
  id: number | null;
  workout_id: number | null;
};

// Counts are null for a number the user typed.
export type UsualNumbers = {
  // In meters per minute.
  paces: { key: string; speed: number; count: number | null }[];
  // The latest first.
  tests: RowingTest[];
  // The test that hard rows take their pace from, in meters per minute. Null
  // once there are enough of them from after it.
  hard_rows_from: { key: string; day: string; speed: number } | null;
  lifts: {
    key: string;
    exercise: string;
    weight_kg: number;
    reps: number;
    best_weight_kg: number | null;
    best_reps: number | null;
    count: number | null;
    // When the user agreed to this weight, instead of typing it.
    agreed: string | null;
  }[];
  // With fewer workouts behind it, a number is a guess.
  enough: number;
};

// With only the key, the typed number is removed.
export type UsualInput = {
  key: string;
  speed?: number;
  exercise?: string;
  weight_kg?: number;
  reps?: number;
};

// A kind of hard row to pick.
export type RowSession = {
  slot: string;
  title: string;
  detail: string;
  minutes: number;
  rpe: number;
};

export type OwnWorkoutInput = {
  workout_type: string;
  title: string;
  minutes: number;
  distance_meters: number | null;
  rpe: number;
  detail: string | null;
  // Meters per minute.
  speed: number | null;
  stroke_rate: number | null;
  sets: LiftingSet[];
};

export type PlanEventInput = {
  event_date: string;
  title: string;
  sport: string;
  distance_meters: number | null;
  target_minutes: number | null;
  // Only the first two change the training around them.
  priority: "main" | "secondary" | "fun";
};

// A race, or anything else on a date that's worth training for.
export type PlanEvent = PlanEventInput & {
  id: number;
  // What the user's bests suggest today.
  predicted_minutes: number | null;
  // The logged workout that did it.
  workout_id: number | null;
};

export type Feel = "good" | "ok" | "rough";

export type PlanWeek = {
  // Always a Monday.
  week_start: string;
  // Null before the plan starts, or before it's set up.
  kind:
    | "easy"
    | "hard"
    | "medium"
    | "return"
    | "taper"
    | "race"
    | "recover"
    | null;
  // The week's load next to a usual week.
  share: number | null;
  team: TeamSession[];
  team_minutes: number;
  events: PlanEvent[];
  // What race days add up to, with warming up.
  event_minutes: number;
  planned: boolean;
  focus: string | null;
  note: string | null;
  // Whether practices or events changed since the week was planned.
  out_of_date: boolean;
  workouts: PlannedWorkout[];
  warnings: string[];
  // Something the log can't tell, to ask before planning.
  question: { kind: "break" | "missed"; last_logged: string | null } | null;
  // What's stopped right now. All training if the sport is null.
  pauses: {
    id: number;
    reason: "pain" | "illness";
    sport: string | null;
    started: string;
  }[];
  // Only in the week of today: what the user said about today, and advice.
  check: { feel: Feel | null; settled: boolean } | null;
  advice: {
    // missed: a hard session that still fits on `day`, in place of an easy one.
    // more: more was done yesterday than planned.
    kind: "missed" | "more";
    workout_id: number;
    day: string;
  } | null;
  // Making the first days back lighter. `last_logged` is set if it's only a gap
  // in the log. All training was off if the sport is null.
  comeback: {
    last_logged: string | null;
    sport: string | null;
    until: string;
  } | null;
  lift_steps: LiftStep[];
  // On Sunday once the day is done, and until Wednesday.
  review: WeekReview | null;
};

// How a week went, and the change to a usual week to offer.
export type WeekReview = {
  week_start: string;
  planned_minutes: number;
  done_minutes: number;
  // The load that was done as a share of the planned one.
  share: number;
  sessions: number;
  sessions_done: number;
  // Days that felt good, OK and rough.
  good: number;
  ok: number;
  rough: number;
  // See REASONS in components/plan/Review.tsx.
  reason: string;
  // Nothing changes if these are the same.
  hours: number;
  new_hours: number;
  // Whether the week after it is planned already.
  next_planned: boolean;
};

// A change in weight to offer after the last lift.
export type LiftStep = {
  exercise: string;
  workout_id: number;
  // up: every rep was done. down: reps were missed twice in a row.
  direction: "up" | "down";
  from_kg: number;
  to_kg: number;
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

// Types that can't be saved without a distance. The API checks this too.
export const DISTANCE_TYPES = ["rowing", "running", "biking"];

// Goal types that can be filled in from logged workouts, and their unit.
export const AUTO_TRACK_UNITS: Record<string, string> = {
  distance: "meters",
  time: "minutes",
  load: "load",
};
