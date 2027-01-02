import type { Page } from "@playwright/test";
import type {
  Goal,
  PlanEvent,
  PlannedWorkout,
  PlanWeek,
  User,
  Workout,
} from "@/lib/types";

// Everything here is made up. The tests always run on this Wednesday.
export const TODAY = "2026-06-10";

export const user: User = {
  email: "alex@example.com",
  first_name: "Alex",
  last_name: "Doe",
  created_at: "2026-01-01T00:00:00Z",
  rowing_unit: "m",
  running_unit: "km",
  biking_unit: "km",
  weight_unit: "kg",
  rowing_display: "pace",
  running_display: "pace",
  week_start: "monday",
  birth_year: 2000,
  sex: "male",
  weight_kg: 80,
  fitness_level: "good",
  max_heart_rate: null,
  resting_heart_rate: null,
  weekly_hours: 6,
  max_weekly_hours: 9,
  easy_row_meters: null,
  free_days: null,
  plan_start: "2026-05-04",
};

export function workout(id: number, day: string, type: string, minutes: number): Workout {
  return {
    id,
    workout_type: type,
    duration_minutes: minutes,
    distance_meters: type === "rowing" ? minutes * 200 : null,
    estimated_rpe: 3,
    workout_date: day,
    created_at: `${day}T12:00:00Z`,
    sets:
      type === "lifting"
        ? [{ exercise: "Back squat", reps: 5, weight_kg: 100 }]
        : [],
  };
}

// Newest first, like the API returns them.
export const workouts = [
  workout(12, "2026-06-09", "lifting", 45),
  workout(11, "2026-06-08", "rowing", 45),
  ...[...Array(10).keys()].map((n) =>
    workout(10 - n, `2026-05-${28 - n * 2}`, n % 2 ? "lifting" : "rowing", 45)
  ),
];

export const planned: PlannedWorkout = {
  id: 1,
  planned_date: TODAY,
  start_time: null,
  workout_type: "rowing",
  slot: "easy",
  title: "Easy",
  detail: "Steady the whole way.",
  sets: [],
  changed: false,
  can_ease: true,
  can_harden: true,
  has_easy: true,
  has_short: true,
  paused: false,
  warning: null,
  why: "Most of the training is easy.",
  source: "https://example.com",
  minutes: 50,
  distance_meters: 10_000,
  rpe: 3,
  speed_low: 197,
  speed_high: 203,
  heart_rate_low: 130,
  heart_rate_high: 145,
  stroke_rate_low: 18,
  stroke_rate_high: 20,
  workout_id: null,
};

export const week: PlanWeek = {
  week_start: "2026-06-08",
  kind: "medium",
  share: 1,
  team: [
    {
      id: 1,
      session_date: "2026-06-11",
      workout_type: "rowing",
      title: "Morning practice",
      minutes: 90,
      rpe: 6,
      start_time: null,
      is_own: false,
      workout_id: null,
    },
  ],
  team_minutes: 90,
  events: [],
  event_minutes: 0,
  planned: true,
  focus: null,
  note: null,
  out_of_date: false,
  workouts: [
    { ...planned, id: 2, planned_date: "2026-06-08", minutes: 45, workout_id: 11 },
    planned,
  ],
  warnings: [],
  question: null,
  pauses: [],
  // Answered already, so that the workout comes first.
  check: { feel: "ok", settled: false },
  advice: null,
  comeback: null,
  lift_steps: [],
  review: null,
};

export const unplanned: PlanWeek = {
  ...week,
  team: [],
  team_minutes: 0,
  planned: false,
  workouts: [],
};

const event: PlanEvent = {
  id: 1,
  event_date: "2026-08-01",
  title: "Summer 5k",
  sport: "running",
  distance_meters: 5000,
  target_minutes: 20,
  priority: "secondary",
  predicted_minutes: 21,
  workout_id: null,
};

const goal: Goal = {
  id: 1,
  goal_type: "distance",
  title: "Row 100 km",
  target_value: 100_000,
  current_value: 54_000,
  unit: "meters",
  tracking: "auto",
  workout_type: "rowing",
  start_date: "2026-05-01",
  created_at: "2026-05-01T00:00:00Z",
};

// Stands in for the API. Returns what the page sent to change something.
export async function fakeApi(page: Page, options: {
    thisWeek?: PlanWeek;
    logged?: Workout[];
    user?: User;
    // The answer to changing a planned workout.
    changed?: PlannedWorkout;
  } = {}) {
  // Set `down` to make the server stop answering.
  const state = { down: false };
  const sent: { method: string; path: string; body: unknown }[] = [];
  const app = { connected: false, last_synced_at: null, error: null, changed: false };

  await page.clock.setFixedTime(new Date(`${TODAY}T09:00:00-04:00`));
  await page.route("**/backend/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace("/backend", "");

    if (state.down) return route.fulfill({ status: 500, body: "Internal Server Error" });
    if (request.method() !== "GET") {
      sent.push({ method: request.method(), path, body: request.postDataJSON() });
      if (path.startsWith("/plan/workouts/")) {
        return route.fulfill({ json: options.changed ?? planned });
      }
      // Answers with all of the numbers, like the GET below.
      if (path !== "/me/usual" && !path.startsWith("/me/tests")) {
        return route.fulfill({ json: { ...workouts[0], id: 99 } });
      }
    }
    if (path === "/plan/weeks") {
      const start = Date.parse(url.searchParams.get("start")!);
      const count = Number(url.searchParams.get("count"));
      const weeks = [...Array(count).keys()].map((n) => {
        const monday = new Date(start + n * 7 * 86_400_000)
          .toISOString()
          .slice(0, 10);
        return monday === week.week_start
          ? (options.thisWeek ?? week)
          : { ...unplanned, week_start: monday };
      });
      return route.fulfill({ json: weeks });
    }
    const answers: Record<string, unknown> = {
      "/me": options.user ?? user,
      "/plan/sessions": [
        { slot: "steady_hard", title: "Steady hard", detail: "Warm up for 10 minutes, then hold a strong, even effort for 20 minutes. Finish with 10 minutes easy.", minutes: 40, rpe: 6 },
        { slot: "thirties", title: "30/9:30s", detail: "Warm up for 15 minutes, then 4 x 30 seconds as hard as you can, each with 9:30 easy after it. Finish with 5 minutes easy.", minutes: 60, rpe: 6 },
        { slot: "twenty_forties", title: "20/40s", detail: "Warm up for 10 minutes, then 50 x 20 seconds at your 2k pace with 40 seconds easy between. Finish with 10 minutes easy.", minutes: 70, rpe: 6 },
        { slot: "king_rat", title: "King Rat", detail: "Warm up for 15 minutes, then 5 x 5 minutes, each as hard as you can repeat, with 5 minutes easy between. Finish with 10 minutes easy.", minutes: 70, rpe: 9 },
      ],
      [path.startsWith("/me/tests") ? path : "/me/usual"]: {
        paces: [{ key: "easy_row", speed: 200, count: 2 }],
        tests: [
          { id: 2, workout_id: null, key: "test_2000", day: "2026-05-20", minutes: 7, rest_minutes: null },
          { id: null, workout_id: 8, key: "test_2000", day: "2026-03-01", minutes: 7.1, rest_minutes: null },
          { id: 1, workout_id: null, key: "test_4x500", day: "2026-04-10", minutes: 6.8, rest_minutes: 6 },
        ],
        hard_rows_from: { key: "test_2000", day: "2026-05-20", speed: 270 },
        lifts: [
          {
            key: "lift:back squat",
            exercise: "Back squat",
            weight_kg: 100,
            reps: 5,
            best_weight_kg: 120,
            best_reps: 3,
            count: 6,
            agreed: null,
          },
        ],
        enough: 3,
      },
      "/workouts/": [...(options.logged ?? []), ...workouts],
      "/goals/": [goal],
      "/plan/events": [event],
      "/concept2": { ...app, sending_allowed: false, weight_class: null },
      "/garmin": app,
      "/me/heart-rates": { max: 200, max_from: "age", resting: null, resting_from: null },
    };
    return path in answers
      ? route.fulfill({ json: answers[path] })
      : route.fulfill({ status: 404, json: { detail: `No answer for ${path}` } });
  });
  return Object.assign(sent, { state });
}
