import type {
  Feel,
  Concept2Status,
  GarminStatus,
  EffortProfile,
  EstimateAnswer,
  Goal,
  GoalChanges,
  GoalInput,
  LiftStep,
  HeartRates,
  PlanWeek,
  PlanEvent,
  PlanEventInput,
  OwnWorkoutInput,
  PlannedWorkout,
  Preferences,
  StravaReview,
  TeamSession,
  TeamSessionInput,
  TrainingWeek,
  RowingTestInput,
  RowSession,
  UsualInput,
  UsualNumbers,
  User,
  Workout,
  WorkoutInput,
} from "@/lib/types";

// The frontend passes these on to the API (see next.config.ts). To the browser
// it's all one site, so it can keep the login in a cookie that scripts, this
// file included, can't read.
const API_BASE_URL = "/backend";

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export const UNREACHABLE =
  "Can't reach your Mac. Check that it's awake and that you're on the same Wi-Fi.";

// Whether the server never got to answer. The frontend's own server says 500
// when it can't pass a request on.
export function isUnreachable(err: unknown): boolean {
  return err instanceof ApiError && (err.status === 0 || err.status >= 500);
}

// Turns a FastAPI error response into a readable message.
async function fail(res: Response, fallback: string): Promise<never> {
  let message = res.status >= 500 ? UNREACHABLE : fallback;

  try {
    const body = await res.json();

    if (typeof body.detail === "string") {
      message = body.detail;
    } else if (Array.isArray(body.detail) && body.detail.length > 0) {
      message = body.detail
        .map((d: { loc?: string[]; msg: string }) => {
          const field = d.loc?.[d.loc.length - 1];
          const msg = d.msg.replace(/^Value error, /, "");
          return field && field !== "body" ? `${field}: ${msg}` : msg;
        })
        .join("; ");
    }
  } catch {
    // Response had no JSON body. Keep the fallback message.
  }

  throw new ApiError(message, res.status);
}

async function request<T>(
  method: string,
  path: string,
  fallback: string,
  body?: object
): Promise<T> {
  // Form data sets its own content type. Everything else is sent as JSON.
  const isForm = body instanceof URLSearchParams;

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: body && !isForm ? { "Content-Type": "application/json" } : {},
      body: isForm ? body : body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError(UNREACHABLE, 0);
  }

  if (!res.ok) await fail(res, fallback);

  return res.json();
}

export function registerUser(data: {
  email: string;
  password: string;
  first_name?: string;
}) {
  return request("POST", "/auth/register", "Registration failed", data);
}

export function loginUser(email: string, password: string) {
  const form = new URLSearchParams({ username: email, password });
  return request("POST", "/auth/login", "Login failed", form);
}

export function logoutUser() {
  return request("POST", "/auth/logout", "Couldn't log out");
}

export function getCurrentUser() {
  return request<User>("GET", "/me", "Unauthorized");
}

export function updateAccount(
  data: Partial<
    Preferences &
      EffortProfile &
      TrainingWeek & { first_name: string; last_name: string }
  >
) {
  return request<User>("PATCH", "/me", "Couldn't save the change", data);
}

export function getHeartRates() {
  return request<HeartRates>("GET", "/me/heart-rates", "Couldn't load your heart rates");
}

export function getUsualNumbers() {
  return request<UsualNumbers>("GET", "/me/usual", "Couldn't load your usual numbers");
}

export function addTest(data: RowingTestInput) {
  return request<UsualNumbers>("POST", "/me/tests", "Couldn't save the test", data);
}

export function deleteTest(id: number) {
  return request<UsualNumbers>("DELETE", `/me/tests/${id}`, "Couldn't delete the test");
}

export function setUsualNumber(data: UsualInput) {
  return request<UsualNumbers>("PUT", "/me/usual", "Couldn't save that", data);
}

export function changeEmail(data: { email: string; current_password: string }) {
  return request<User>("PUT", "/me/email", "Couldn't change your email", data);
}

export function changePassword(data: {
  current_password: string;
  new_password: string;
}) {
  return request("PUT", "/me/password", "Couldn't change your password", data);
}

export function logoutOtherDevices() {
  return request<{ ended: number }>(
    "POST",
    "/me/logout-others",
    "Couldn't log out your other devices"
  );
}

export function exportData() {
  return request<object>("GET", "/me/export", "Couldn't export your data");
}

export function deleteAccount(data: { current_password: string }) {
  return request("POST", "/me/delete", "Couldn't delete your account", data);
}

export function getWorkouts() {
  return request<Workout[]>("GET", "/workouts/", "Couldn't load your workouts");
}

export function createWorkout(data: WorkoutInput) {
  return request<Workout>("POST", "/workouts/", "Couldn't save the workout", data);
}

export function updateWorkout(id: number, data: WorkoutInput) {
  return request<Workout>("PUT", `/workouts/${id}`, "Couldn't save the workout", data);
}

export function deleteWorkout(id: number) {
  return request("DELETE", `/workouts/${id}`, "Couldn't delete the workout");
}

// The same for when the page is closing, so nobody waits for the answer.
export function deleteWorkoutOnExit(id: number) {
  fetch(`${API_BASE_URL}/workouts/${id}`, {
    method: "DELETE",
    keepalive: true,
  }).catch(() => {});
}

export function answerEstimate(id: number, answer: EstimateAnswer | null) {
  return request<Workout>(
    "PUT",
    `/workouts/${id}/estimate-answer`,
    "Couldn't save your answer",
    { answer }
  );
}

export function getGoals() {
  return request<Goal[]>("GET", "/goals/", "Couldn't load your goals");
}

export function createGoal(data: GoalInput) {
  return request<Goal>("POST", "/goals/", "Couldn't save the goal", data);
}

export function updateGoal(id: number, data: GoalChanges) {
  return request<Goal>("PATCH", `/goals/${id}`, "Couldn't save the goal", data);
}

export function deleteGoal(id: number) {
  return request("DELETE", `/goals/${id}`, "Couldn't delete the goal");
}

// `week` is any day of the week, and `today` is the user's own day.
export function getPlan(week: string, today: string) {
  return request<PlanWeek>(
    "GET",
    `/plan/weeks/${week}?today=${today}`,
    "Couldn't load your plan"
  );
}

// Up to six weeks in a row, for a month of the calendar.
export function getPlans(start: string, count: number, today: string) {
  return request<PlanWeek[]>(
    "GET",
    `/plan/weeks?start=${start}&count=${count}&today=${today}`,
    "Couldn't load the calendar"
  );
}

export function planWeek(
  week: string,
  data: {
    today: string;
    focus: string | null;
    answer: boolean;
    // Keeps today and what the user changed, and plans the days left.
    adjust?: boolean;
  }
) {
  return request<PlanWeek>("PUT", `/plan/weeks/${week}`, "Couldn't plan this week", data);
}

export function clearPlan(week: string) {
  return request("DELETE", `/plan/weeks/${week}`, "Couldn't remove the plan");
}

export function updatePlanned(
  id: number,
  data: {
    planned_date?: string;
    workout_type?: string;
    start_time?: string | null;
  }
) {
  return request<PlannedWorkout>(
    "PATCH",
    `/plan/workouts/${id}`,
    "Couldn't change the workout",
    data
  );
}

const CHANGE_FAILED = "Couldn't change the workout";

export function stepPlanned(id: number, direction: "easier" | "harder") {
  return request<PlannedWorkout>(
    "POST",
    `/plan/workouts/${id}/step`,
    CHANGE_FAILED,
    { direction }
  );
}

export function writePlanned(id: number, data: OwnWorkoutInput) {
  return request<PlannedWorkout>("PUT", `/plan/workouts/${id}`, CHANGE_FAILED, data);
}

export function pickVersion(id: number, kind: "easy" | "short" | "rest") {
  return request<PlannedWorkout>(
    "POST",
    `/plan/workouts/${id}/version`,
    CHANGE_FAILED,
    { kind }
  );
}

// The hard rows to pick from, easier ones first.
export function getSessions() {
  return request<RowSession[]>("GET", "/plan/sessions", "Couldn't load the sessions");
}

export function pickSession(id: number, slot: string) {
  return request<PlannedWorkout>(
    "POST",
    `/plan/workouts/${id}/session`,
    CHANGE_FAILED,
    { slot }
  );
}

// How the user feels today, or that they'd rather leave the day as it is.
export function saveCheck(data: { today: string; feel?: Feel; settled?: boolean }) {
  return request("PUT", "/plan/today", "Couldn't save that", data);
}

// Moves yesterday's missed hard session to the day the plan suggests.
export function catchUp(today: string) {
  return request("POST", "/plan/catch-up", CHANGE_FAILED, { today });
}

// Closes the review of a week, with the hours a usual week has from now on.
export function answerReview(week: string, hours: number, today: string) {
  return request("POST", "/plan/review", "Couldn't save that", {
    today,
    week_start: week,
    hours,
  });
}

// Makes the first days after time off lighter.
export function easeBackIn(today: string) {
  return request("POST", "/plan/comeback", CHANGE_FAILED, { today });
}

// Changes the weight of one exercise as offered, or leaves it.
export function answerLiftStep(step: LiftStep, accept: boolean, today: string) {
  const { exercise, workout_id } = step;
  return request("POST", "/plan/lift-steps", CHANGE_FAILED, {
    today,
    exercise,
    workout_id,
    accept,
  });
}

export function addPause(data: {
  today: string;
  reason: "pain" | "illness";
  // Null for all training.
  sport: string | null;
}) {
  return request("POST", "/plan/pauses", "Couldn't pause it", data);
}

export function endPause(id: number, today: string) {
  return request("POST", `/plan/pauses/${id}/end`, "Couldn't end the pause", {
    today,
  });
}

export function restorePlanned(id: number) {
  return request<PlannedWorkout>(
    "POST",
    `/plan/workouts/${id}/restore`,
    CHANGE_FAILED
  );
}

export function dropPlanned(id: number) {
  return request("DELETE", `/plan/workouts/${id}`, "Couldn't remove the workout");
}

export function addTeamSession(data: TeamSessionInput & { weeks: number }) {
  return request<TeamSession[]>("POST", "/plan/team", "Couldn't add the practice", data);
}

// Leaves out sessions that are already there, and returns the new ones.
export function addSchedule(sessions: TeamSessionInput[]) {
  return request<TeamSession[]>(
    "POST",
    "/plan/team/schedule",
    "Couldn't add the schedule",
    { sessions }
  );
}

export function updateTeamSession(id: number, data: TeamSessionInput) {
  return request<TeamSession>(
    "PUT",
    `/plan/team/${id}`,
    "Couldn't change the practice",
    data
  );
}

export function deleteTeamSession(id: number) {
  return request("DELETE", `/plan/team/${id}`, "Couldn't remove the practice");
}

export function getEvents() {
  return request<PlanEvent[]>("GET", "/plan/events", "Couldn't load your events");
}

export function addEvent(data: PlanEventInput) {
  return request<PlanEvent>("POST", "/plan/events", "Couldn't add the event", data);
}

export function updateEvent(id: number, data: PlanEventInput) {
  return request<PlanEvent>(
    "PUT",
    `/plan/events/${id}`,
    "Couldn't change the event",
    data
  );
}

export function deleteEvent(id: number) {
  return request("DELETE", `/plan/events/${id}`, "Couldn't remove the event");
}

export function getConcept2() {
  return request<Concept2Status>("GET", "/concept2/", "Couldn't check Concept2");
}

export function connectConcept2(data: { token: string; start_date: string }) {
  return request<Concept2Status>("PUT", "/concept2/", "Couldn't connect to Concept2", data);
}

export function updateConcept2(data: { weight_class: "H" | "L" | null }) {
  return request<Concept2Status>("PATCH", "/concept2/", "Couldn't save the change", data);
}

export function syncConcept2() {
  return request<Concept2Status>("POST", "/concept2/sync", "Couldn't sync with Concept2");
}

export function disconnectConcept2() {
  return request<Concept2Status>("DELETE", "/concept2/", "Couldn't disconnect Concept2");
}

export function getGarmin() {
  return request<GarminStatus>("GET", "/garmin/", "Couldn't check Garmin");
}

export function connectGarmin(data: { api_key: string; start_date: string }) {
  return request<GarminStatus>("PUT", "/garmin/", "Couldn't connect to Garmin", data);
}

export function syncGarmin() {
  return request<GarminStatus>("POST", "/garmin/sync", "Couldn't sync with Garmin");
}

export function disconnectGarmin() {
  return request<GarminStatus>("DELETE", "/garmin/", "Couldn't disconnect Garmin");
}

// The user's time zone, because Strava's dates are in UTC.
function stravaFile(activitiesCsv: string) {
  return {
    activities_csv: activitiesCsv,
    time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}

export function previewStrava(activitiesCsv: string) {
  return request<StravaReview>(
    "POST",
    "/strava/preview",
    "Couldn't read the file",
    stravaFile(activitiesCsv)
  );
}

export function importStrava(activitiesCsv: string, activityIds: number[]) {
  return request<{ added: number }>(
    "POST",
    "/strava/import",
    "Couldn't import the workouts",
    { ...stravaFile(activitiesCsv), activity_ids: activityIds }
  );
}
