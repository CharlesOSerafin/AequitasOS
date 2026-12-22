"use client";

import { useEffect, useState } from "react";

import {
  ApiError,
  createGoal,
  createWorkout,
  deleteGoal,
  deleteWorkout,
  getCurrentUser,
  getGoals,
  getWorkouts,
  updateGoal,
  updateWorkout,
} from "@/lib/api";

import {
  formatDate,
  summarizeLoad,
  toDateString,
  weeklyTotals,
  workoutLoad,
} from "@/lib/training";

import { useRouter } from "next/navigation";

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  LabelList,
} from "recharts";

type User = {
  email: string;
  first_name?: string;
};

type Workout = {
  id: number;
  workout_type: string;
  duration_minutes: number;
  distance_meters?: number;
  intensity_rpe?: number;
  notes?: string;
  workout_date: string;
  created_at: string;
};

type Goal = {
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

const WORKOUT_TYPES = ["rowing", "running", "biking", "lifting", "recovery"];

// Goal types that can be filled in from logged workouts, and their unit.
const AUTO_TRACK_UNITS: Record<string, string> = {
  distance: "meters",
  time: "minutes",
  load: "load",
};

const CHART_BLUE = "#257de0";

// Newest training day first, like the API returns them.
function sortWorkouts(workouts: Workout[]): Workout[] {
  return [...workouts].sort(
    (a, b) =>
      b.workout_date.localeCompare(a.workout_date) ||
      b.created_at.localeCompare(a.created_at) ||
      b.id - a.id
  );
}

export default function DashboardPage() {
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);

  // Set in the browser after loading, since the server's day can differ.
  const [today, setToday] = useState("");

  const [workoutType, setWorkoutType] = useState("rowing");
  const [durationMinutes, setDurationMinutes] = useState("");
  const [distanceMeters, setDistanceMeters] = useState("");
  const [intensityRpe, setIntensityRpe] = useState("");
  const [notes, setNotes] = useState("");
  // Empty means today.
  const [workoutDate, setWorkoutDate] = useState("");

  const [goalType, setGoalType] = useState("distance");
  const [goalTitle, setGoalTitle] = useState("");
  const [goalTargetValue, setGoalTargetValue] = useState("");
  const [goalCurrentValue, setGoalCurrentValue] = useState("");
  const [goalUnit, setGoalUnit] = useState("meters");
  const [goalAutoTrack, setGoalAutoTrack] = useState(true);
  const [goalWorkoutType, setGoalWorkoutType] = useState("");
  // Empty means today.
  const [goalStartDate, setGoalStartDate] = useState("");

  const [editingGoalId, setEditingGoalId] = useState<number | null>(null);
  const [editGoalTitle, setEditGoalTitle] = useState("");
  const [editGoalTarget, setEditGoalTarget] = useState("");
  const [editGoalCurrent, setEditGoalCurrent] = useState("");
  const [editGoalUnit, setEditGoalUnit] = useState("");
  const [editGoalStart, setEditGoalStart] = useState("");

  const [error, setError] = useState("");

  const canAutoTrack = goalType in AUTO_TRACK_UNITS;
  const goalIsAuto = canAutoTrack && goalAutoTrack;

  const [editingWorkoutId, setEditingWorkoutId] = useState<number | null>(null);
  const [editWorkoutType, setEditWorkoutType] = useState("");
  const [editDurationMinutes, setEditDurationMinutes] = useState("");
  const [editDistanceMeters, setEditDistanceMeters] = useState("");
  const [editIntensityRpe, setEditIntensityRpe] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editWorkoutDate, setEditWorkoutDate] = useState("");

  const totalWorkouts = workouts.length;

  const totalDistance = workouts.reduce(
    (sum, workout) => sum + (workout.distance_meters || 0),
    0
  );

  const totalMinutes = workouts.reduce(
    (sum, workout) => sum + workout.duration_minutes,
    0
  );

  const rpeWorkouts = workouts.filter((workout) => workout.intensity_rpe);

  const averageRpe =
    rpeWorkouts.length > 0
      ? rpeWorkouts.reduce(
          (sum, workout) => sum + (workout.intensity_rpe || 0),
          0
        ) / rpeWorkouts.length
      : 0;

  const trainingLoad = workouts.reduce(
    (sum, workout) => sum + workoutLoad(workout),
    0
  );

  const loadSummary = today ? summarizeLoad(workouts, today) : null;
  const weeks = today ? weeklyTotals(workouts, today) : [];

  const workoutTypeData = Object.entries(
    workouts.reduce((acc, workout) => {
      acc[workout.workout_type] = (acc[workout.workout_type] || 0) + 1;
      return acc;
    }, {} as Record<string, number>)
  )
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  useEffect(() => {
    async function loadDashboard() {
      const token = localStorage.getItem("aequitas_token");

      if (!token) {
        router.push("/login");
        return;
      }

      try {
        const userData = await getCurrentUser(token);
        setUser(userData);
        setToday(toDateString(new Date()));
      } catch (err) {
        // Only a rejected token sends the user back to login. A network
        // error or server error leaves them signed in with a message.
        if (err instanceof ApiError && err.status === 401) {
          localStorage.removeItem("aequitas_token");
          router.push("/login");
        } else {
          setError("Couldn't reach the server. Is the backend running?");
        }
        return;
      }

      try {
        setWorkouts(await getWorkouts(token));
      } catch (err) {
        setError(errorMessage(err));
      }

      try {
        setGoals(await getGoals(token));
      } catch (err) {
        setError(errorMessage(err));
      }
    }

    loadDashboard();
  }, [router]);

  // Keep "today" right when the page is left open overnight.
  useEffect(() => {
    const update = () => setToday(toDateString(new Date()));
    window.addEventListener("focus", update);
    return () => window.removeEventListener("focus", update);
  }, []);

  function errorMessage(err: unknown) {
    return err instanceof Error ? err.message : "Something went wrong";
  }

  // Runs an API call with the saved token. Shows errors on the page and
  // sends the user to login only if the token has been rejected.
  async function withToken<T>(
    action: (token: string) => Promise<T>
  ): Promise<T | undefined> {
    const token = localStorage.getItem("aequitas_token");

    if (!token) {
      router.push("/login");
      return undefined;
    }

    setError("");

    try {
      return await action(token);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        localStorage.removeItem("aequitas_token");
        router.push("/login");
        return undefined;
      }

      setError(errorMessage(err));
      return undefined;
    }
  }

  // Auto-tracked goals change whenever workouts change, so reload them.
  async function refreshGoals(token: string) {
    try {
      setGoals(await getGoals(token));
    } catch {
      // Keep the goals already on screen.
    }
  }

  async function handleCreateWorkout(e: React.FormEvent) {
    e.preventDefault();

    const newWorkout = await withToken(async (token) => {
      const created = await createWorkout(token, {
        workout_type: workoutType,
        duration_minutes: Number(durationMinutes),
        distance_meters: distanceMeters ? Number(distanceMeters) : undefined,
        intensity_rpe: intensityRpe ? Number(intensityRpe) : undefined,
        notes: notes || undefined,
        workout_date: workoutDate || toDateString(new Date()),
      });
      await refreshGoals(token);
      return created;
    });

    if (!newWorkout) return;

    setWorkouts(sortWorkouts([newWorkout, ...workouts]));

    setDurationMinutes("");
    setDistanceMeters("");
    setIntensityRpe("");
    setNotes("");
    setWorkoutDate("");
  }

  async function handleCreateGoal(e: React.FormEvent) {
    e.preventDefault();

    const newGoal = await withToken((token) =>
      createGoal(token, {
        goal_type: goalType,
        title: goalTitle,
        target_value: Number(goalTargetValue),
        unit: goalIsAuto ? AUTO_TRACK_UNITS[goalType] : goalUnit,
        tracking: goalIsAuto ? "auto" : "manual",
        ...(goalIsAuto
          ? {
              workout_type: goalWorkoutType || undefined,
              start_date: goalStartDate || toDateString(new Date()),
            }
          : { current_value: goalCurrentValue ? Number(goalCurrentValue) : 0 }),
      })
    );

    if (!newGoal) return;

    setGoals([newGoal, ...goals]);

    setGoalTitle("");
    setGoalTargetValue("");
    setGoalCurrentValue("");
    setGoalStartDate("");
  }

  function startEditingGoal(goal: Goal) {
    setEditingGoalId(goal.id);
    setEditGoalTitle(goal.title);
    setEditGoalTarget(String(goal.target_value));
    setEditGoalCurrent(String(goal.current_value));
    setEditGoalUnit(goal.unit);
    setEditGoalStart(goal.start_date || "");
  }

  async function handleUpdateGoal(goal: Goal) {
    const updated = await withToken((token) =>
      updateGoal(token, goal.id, {
        title: editGoalTitle,
        target_value: Number(editGoalTarget),
        ...(goal.tracking === "manual"
          ? { current_value: Number(editGoalCurrent), unit: editGoalUnit }
          : editGoalStart
            ? { start_date: editGoalStart }
            : {}),
      })
    );

    if (!updated) return;

    setGoals(goals.map((g) => (g.id === goal.id ? updated : g)));
    setEditingGoalId(null);
  }

  async function handleDeleteGoal(goalId: number) {
    const result = await withToken((token) => deleteGoal(token, goalId));

    if (!result) return;

    setGoals(goals.filter((goal) => goal.id !== goalId));
  }

  async function handleDeleteWorkout(workoutId: number) {
    const result = await withToken(async (token) => {
      const deleted = await deleteWorkout(token, workoutId);
      await refreshGoals(token);
      return deleted;
    });

    if (!result) return;

    setWorkouts(workouts.filter((workout) => workout.id !== workoutId));
  }

  function startEditing(workout: Workout) {
    setEditingWorkoutId(workout.id);
    setEditWorkoutType(workout.workout_type);
    setEditDurationMinutes(String(workout.duration_minutes));
    setEditDistanceMeters(
      workout.distance_meters ? String(workout.distance_meters) : ""
    );
    setEditIntensityRpe(
      workout.intensity_rpe ? String(workout.intensity_rpe) : ""
    );
    setEditNotes(workout.notes || "");
    setEditWorkoutDate(workout.workout_date);
  }

  function cancelEditing() {
    setEditingWorkoutId(null);
    setEditWorkoutType("");
    setEditDurationMinutes("");
    setEditDistanceMeters("");
    setEditIntensityRpe("");
    setEditNotes("");
    setEditWorkoutDate("");
  }

  async function handleUpdateWorkout(workoutId: number) {
    const updatedWorkout = await withToken(async (token) => {
      const updated = await updateWorkout(token, workoutId, {
        workout_type: editWorkoutType,
        duration_minutes: Number(editDurationMinutes),
        distance_meters: editDistanceMeters
          ? Number(editDistanceMeters)
          : undefined,
        intensity_rpe: editIntensityRpe ? Number(editIntensityRpe) : undefined,
        notes: editNotes || undefined,
        workout_date: editWorkoutDate || undefined,
      });
      await refreshGoals(token);
      return updated;
    });

    if (!updatedWorkout) return;

    setWorkouts(
      sortWorkouts(
        workouts.map((workout) =>
          workout.id === workoutId ? updatedWorkout : workout
        )
      )
    );

    cancelEditing();
  }

  function logout() {
    localStorage.removeItem("aequitas_token");
    router.push("/login");
  }

  return (
    <main className="min-h-screen p-8 bg-gray-50">
      <div className="max-w-6xl mx-auto space-y-8">
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-3xl font-bold">Aequitas Dashboard</h1>

            {user && (
              <p className="text-gray-600">
                Welcome, {user.first_name || user.email}
              </p>
            )}
          </div>

          <button
            onClick={logout}
            className="border px-4 py-2 rounded bg-white"
          >
            Logout
          </button>
        </div>

        {error && (
          <div className="flex justify-between items-start gap-4 text-red-700 bg-red-50 border border-red-200 rounded-xl p-4">
            <p>{error}</p>
            <button onClick={() => setError("")} className="text-sm underline">
              Dismiss
            </button>
          </div>
        )}

        <section className="grid gap-4 md:grid-cols-5">
          <div className="bg-white border rounded-xl p-5">
            <p className="text-sm text-gray-500">Total Workouts</p>
            <p className="text-2xl font-bold">{totalWorkouts}</p>
          </div>

          <div className="bg-white border rounded-xl p-5">
            <p className="text-sm text-gray-500">Total Distance</p>
            <p className="text-2xl font-bold">
              {(totalDistance / 1000).toFixed(1)} km
            </p>
          </div>

          <div className="bg-white border rounded-xl p-5">
            <p className="text-sm text-gray-500">Training Time</p>
            <p className="text-2xl font-bold">{totalMinutes} min</p>
          </div>

          <div className="bg-white border rounded-xl p-5">
            <p className="text-sm text-gray-500">Average RPE</p>
            <p className="text-2xl font-bold">{averageRpe.toFixed(1)}</p>
          </div>

          <div className="bg-white border rounded-xl p-5">
            <p className="text-sm text-gray-500">Training Load</p>
            <p className="text-2xl font-bold">{trainingLoad.toFixed(0)}</p>
          </div>
        </section>

        <section className="space-y-2">
          <div className="grid gap-4 md:grid-cols-3">
            <div className="bg-white border rounded-xl p-5">
              <p className="text-sm text-gray-500">Load, Last 7 Days</p>
              <p className="text-2xl font-bold">
                {loadSummary ? loadSummary.last7.toFixed(0) : "–"}
              </p>
            </div>

            <div className="bg-white border rounded-xl p-5">
              <p className="text-sm text-gray-500">
                Average Week, Last 28 Days
              </p>
              <p className="text-2xl font-bold">
                {loadSummary?.averageWeek != null
                  ? loadSummary.averageWeek.toFixed(0)
                  : "–"}
              </p>
            </div>

            <div className="bg-white border rounded-xl p-5">
              <p className="text-sm text-gray-500">Last 7 Days vs Average</p>
              <p className="text-2xl font-bold">
                {loadSummary ? loadSummary.status : "–"}
              </p>
              {loadSummary?.changePercent != null && (
                <p className="text-sm text-gray-500">
                  {loadSummary.changePercent >= 0 ? "+" : "−"}
                  {Math.abs(loadSummary.changePercent).toFixed(0)}%
                </p>
              )}
            </div>
          </div>

          <p className="text-sm text-gray-500">
            Load is minutes × RPE. Workouts without an RPE count as RPE 1. This
            compares your own numbers and isn&apos;t medical advice.
          </p>
        </section>

        <section className="bg-white border rounded-xl p-6 space-y-4">
          <h2 className="text-xl font-semibold">Create Goal</h2>

          <form
            onSubmit={handleCreateGoal}
            className="grid gap-4 md:grid-cols-2"
          >
            <select
              className="border p-3 rounded"
              value={goalType}
              onChange={(e) => setGoalType(e.target.value)}
            >
              <option value="distance">Distance</option>
              <option value="time">Time</option>
              <option value="load">Training Load</option>
              <option value="strength">Strength</option>
            </select>

            <input
              className="border p-3 rounded"
              placeholder="Goal title"
              required
              maxLength={255}
              value={goalTitle}
              onChange={(e) => setGoalTitle(e.target.value)}
            />

            {canAutoTrack && (
              <label className="flex items-center gap-2 md:col-span-2 text-gray-700">
                <input
                  type="checkbox"
                  checked={goalAutoTrack}
                  onChange={(e) => setGoalAutoTrack(e.target.checked)}
                />
                Track progress automatically from my workouts
              </label>
            )}

            <input
              className="border p-3 rounded"
              type="number"
              min="0"
              step="any"
              required
              placeholder={
                goalIsAuto
                  ? `Target (${AUTO_TRACK_UNITS[goalType]})`
                  : "Target value"
              }
              value={goalTargetValue}
              onChange={(e) => setGoalTargetValue(e.target.value)}
            />

            {goalIsAuto ? (
              <>
                <select
                  className="border p-3 rounded"
                  value={goalWorkoutType}
                  onChange={(e) => setGoalWorkoutType(e.target.value)}
                >
                  <option value="">Count all workout types</option>
                  {WORKOUT_TYPES.map((type) => (
                    <option key={type} value={type}>
                      Only {type}
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-3 md:col-span-2 text-gray-700">
                  Count workouts from
                  <input
                    className="border p-3 rounded"
                    type="date"
                    value={goalStartDate || today}
                    onChange={(e) => setGoalStartDate(e.target.value)}
                  />
                </label>
              </>
            ) : (
              <>
                <input
                  className="border p-3 rounded"
                  type="number"
                  min="0"
                  step="any"
                  placeholder="Current value"
                  value={goalCurrentValue}
                  onChange={(e) => setGoalCurrentValue(e.target.value)}
                />

                <input
                  className="border p-3 rounded md:col-span-2"
                  placeholder="Unit, e.g. meters, minutes, kg"
                  required
                  maxLength={50}
                  value={goalUnit}
                  onChange={(e) => setGoalUnit(e.target.value)}
                />
              </>
            )}

            <button className="bg-black text-white p-3 rounded md:col-span-2">
              Save Goal
            </button>
          </form>
        </section>

        <section className="grid gap-4 md:grid-cols-2">
          {goals.length === 0 ? (
            <div className="bg-white border rounded-xl p-6">
              <p className="text-gray-600">No goals created yet.</p>
            </div>
          ) : (
            goals.map((goal) => {
              const progress =
                goal.target_value > 0
                  ? Math.min(
                      (goal.current_value / goal.target_value) * 100,
                      100
                    )
                  : 0;

              if (editingGoalId === goal.id) {
                return (
                  <div
                    key={goal.id}
                    className="bg-white border rounded-xl p-6 grid gap-3"
                  >
                    <input
                      className="border p-3 rounded"
                      placeholder="Goal title"
                      value={editGoalTitle}
                      onChange={(e) => setEditGoalTitle(e.target.value)}
                    />

                    <input
                      className="border p-3 rounded"
                      type="number"
                      min="0"
                      step="any"
                      placeholder="Target value"
                      value={editGoalTarget}
                      onChange={(e) => setEditGoalTarget(e.target.value)}
                    />

                    {goal.tracking === "manual" && (
                      <>
                        <input
                          className="border p-3 rounded"
                          type="number"
                          min="0"
                          step="any"
                          placeholder="Current value"
                          value={editGoalCurrent}
                          onChange={(e) => setEditGoalCurrent(e.target.value)}
                        />

                        <input
                          className="border p-3 rounded"
                          placeholder="Unit"
                          value={editGoalUnit}
                          onChange={(e) => setEditGoalUnit(e.target.value)}
                        />
                      </>
                    )}

                    {goal.tracking === "auto" && (
                      <label className="flex items-center gap-3 text-gray-700">
                        Count workouts from
                        <input
                          className="border p-3 rounded"
                          type="date"
                          value={editGoalStart}
                          onChange={(e) => setEditGoalStart(e.target.value)}
                        />
                      </label>
                    )}

                    <div className="flex gap-3">
                      <button
                        onClick={() => handleUpdateGoal(goal)}
                        className="bg-black text-white px-4 py-2 rounded"
                      >
                        Save
                      </button>

                      <button
                        onClick={() => setEditingGoalId(null)}
                        className="border px-4 py-2 rounded bg-white"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={goal.id}
                  className="bg-white border rounded-xl p-6 space-y-3"
                >
                  <div className="flex justify-between items-start">
                    <div>
                      <p className="text-sm text-gray-500 capitalize">
                        {goal.goal_type}
                        {goal.tracking === "auto" &&
                          ` · from ${goal.workout_type || "all"} workouts${
                            goal.start_date
                              ? ` since ${formatDate(goal.start_date)}`
                              : ""
                          }`}
                      </p>

                      <h3 className="text-lg font-semibold">
                        {goal.title}
                      </h3>
                    </div>

                    <div className="flex gap-2">
                      <button
                        onClick={() => startEditingGoal(goal)}
                        className="border rounded px-3 py-1"
                      >
                        Edit
                      </button>

                      <button
                        onClick={() => handleDeleteGoal(goal.id)}
                        className="text-red-600 border border-red-300 rounded px-3 py-1"
                      >
                        Delete
                      </button>
                    </div>
                  </div>

                  <p className="text-gray-700">
                    {Number(goal.current_value.toFixed(1)).toLocaleString()} /{" "}
                    {goal.target_value.toLocaleString()} {goal.unit}
                  </p>

                  <div className="w-full bg-gray-200 rounded-full h-3">
                    <div
                      className="bg-black h-3 rounded-full"
                      style={{ width: `${progress}%` }}
                    />
                  </div>

                  <p className="text-sm text-gray-500">
                    {progress.toFixed(1)}% complete
                  </p>
                </div>
              );
            })
          )}
        </section>

        <section className="bg-white border rounded-xl p-6 space-y-4">
          <h2 className="text-xl font-semibold">Log Workout</h2>

          <form
            onSubmit={handleCreateWorkout}
            className="grid gap-4 md:grid-cols-2"
          >
            <select
              className="border p-3 rounded"
              value={workoutType}
              onChange={(e) => setWorkoutType(e.target.value)}
            >
              <option value="rowing">Rowing</option>
              <option value="running">Running</option>
              <option value="biking">Biking</option>
              <option value="lifting">Lifting</option>
              <option value="recovery">Recovery</option>
            </select>

            <label className="flex items-center gap-3 text-gray-700">
              Date
              <input
                className="border p-3 rounded flex-1"
                type="date"
                max={today || undefined}
                value={workoutDate || today}
                onChange={(e) => setWorkoutDate(e.target.value)}
              />
            </label>

            <input
              className="border p-3 rounded"
              type="number"
              min="0"
              step="any"
              required
              placeholder="Duration minutes"
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(e.target.value)}
            />

            <input
              className="border p-3 rounded"
              type="number"
              min="0"
              step="any"
              placeholder="Distance meters"
              value={distanceMeters}
              onChange={(e) => setDistanceMeters(e.target.value)}
            />

            <input
              className="border p-3 rounded"
              type="number"
              min="1"
              max="10"
              step="any"
              placeholder="Intensity RPE 1-10"
              value={intensityRpe}
              onChange={(e) => setIntensityRpe(e.target.value)}
            />

            <textarea
              className="border p-3 rounded md:col-span-2"
              placeholder="Notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />

            <button className="bg-black text-white p-3 rounded md:col-span-2">
              Save Workout
            </button>
          </form>
        </section>

        <section className="bg-white border rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-xl font-semibold">Weekly Training Load</h2>
            <p className="text-sm text-gray-500">
              Weeks start on Monday. The last bar is this week so far.
            </p>
          </div>

          {weeks.length === 0 ? (
            <p className="text-gray-600">No workouts logged yet.</p>
          ) : (
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weeks}>
                  <CartesianGrid vertical={false} stroke="#e5e7eb" />
                  <XAxis dataKey="week" tickLine={false} />
                  <YAxis tickLine={false} axisLine={false} />
                  <Tooltip
                    cursor={{ fill: "#f3f4f6" }}
                    labelFormatter={(week) => `Week of ${week}`}
                    formatter={(value) => [Number(value).toFixed(0), "Load"]}
                  />
                  <Bar
                    dataKey="load"
                    fill={CHART_BLUE}
                    maxBarSize={24}
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="bg-white border rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-xl font-semibold">Weekly Distance (km)</h2>
            <p className="text-sm text-gray-500">
              Weeks start on Monday. The last bar is this week so far.
            </p>
          </div>

          {weeks.length === 0 ? (
            <p className="text-gray-600">No workouts logged yet.</p>
          ) : (
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weeks}>
                  <CartesianGrid vertical={false} stroke="#e5e7eb" />
                  <XAxis dataKey="week" tickLine={false} />
                  <YAxis tickLine={false} axisLine={false} />
                  <Tooltip
                    cursor={{ fill: "#f3f4f6" }}
                    labelFormatter={(week) => `Week of ${week}`}
                    formatter={(value) => [`${Number(value).toFixed(1)} km`, "Distance"]}
                  />
                  <Bar
                    dataKey="distanceKm"
                    fill={CHART_BLUE}
                    maxBarSize={24}
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="bg-white border rounded-xl p-6 space-y-4">
          <h2 className="text-xl font-semibold">Workouts by Type</h2>

          {workoutTypeData.length === 0 ? (
            <p className="text-gray-600">No workouts logged yet.</p>
          ) : (
            <div style={{ height: workoutTypeData.length * 44 + 10 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={workoutTypeData}
                  layout="vertical"
                  margin={{ right: 40 }}
                >
                  <XAxis type="number" hide />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={80}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: "#f3f4f6" }}
                    formatter={(value) => [value, "Workouts"]}
                  />
                  <Bar
                    dataKey="count"
                    fill={CHART_BLUE}
                    maxBarSize={24}
                    radius={[0, 4, 4, 0]}
                  >
                    <LabelList dataKey="count" position="right" fill="#374151" />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold">Workout History</h2>

          {workouts.length === 0 ? (
            <p className="text-gray-600">No workouts logged yet.</p>
          ) : (
            <div className="grid gap-4">
              {workouts.map((workout) => (
                <div
                  key={workout.id}
                  className="bg-white border rounded-xl p-5"
                >
                  {editingWorkoutId === workout.id ? (
                    <div className="grid gap-3">
                      <select
                        className="border p-3 rounded"
                        value={editWorkoutType}
                        onChange={(e) => setEditWorkoutType(e.target.value)}
                      >
                        <option value="rowing">Rowing</option>
                        <option value="running">Running</option>
                        <option value="biking">Biking</option>
                        <option value="lifting">Lifting</option>
                        <option value="recovery">Recovery</option>
                      </select>

                      <input
                        className="border p-3 rounded"
                        type="date"
                        aria-label="Workout date"
                        max={today || undefined}
                        value={editWorkoutDate}
                        onChange={(e) => setEditWorkoutDate(e.target.value)}
                      />

                      <input
                        className="border p-3 rounded"
                        value={editDurationMinutes}
                        onChange={(e) =>
                          setEditDurationMinutes(e.target.value)
                        }
                        placeholder="Duration minutes"
                      />

                      <input
                        className="border p-3 rounded"
                        value={editDistanceMeters}
                        onChange={(e) => setEditDistanceMeters(e.target.value)}
                        placeholder="Distance meters"
                      />

                      <input
                        className="border p-3 rounded"
                        value={editIntensityRpe}
                        onChange={(e) => setEditIntensityRpe(e.target.value)}
                        placeholder="Intensity RPE"
                      />

                      <textarea
                        className="border p-3 rounded"
                        value={editNotes}
                        onChange={(e) => setEditNotes(e.target.value)}
                        placeholder="Notes"
                      />

                      <div className="flex gap-3">
                        <button
                          onClick={() => handleUpdateWorkout(workout.id)}
                          className="bg-black text-white px-4 py-2 rounded"
                        >
                          Save
                        </button>

                        <button
                          onClick={cancelEditing}
                          className="border px-4 py-2 rounded bg-white"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex justify-between">
                        <div>
                          <h3 className="font-semibold capitalize">
                            {workout.workout_type}
                          </h3>

                          <p className="text-sm text-gray-500">
                            {formatDate(workout.workout_date)}
                          </p>
                        </div>

                        <span className="text-sm text-gray-500">
                          {workout.duration_minutes} min
                        </span>
                      </div>

                      <p className="text-gray-700 mt-2">
                        {workout.distance_meters
                          ? `${workout.distance_meters} meters`
                          : "No distance"}
                      </p>

                      {workout.intensity_rpe && (
                        <p className="text-gray-700">
                          RPE: {workout.intensity_rpe}/10
                        </p>
                      )}

                      {workout.notes && (
                        <p className="text-gray-600 mt-2">{workout.notes}</p>
                      )}

                      <div className="flex gap-3 mt-4">
                        <button
                          onClick={() => startEditing(workout)}
                          className="border px-4 py-2 rounded bg-white"
                        >
                          Edit
                        </button>

                        <button
                          onClick={() => handleDeleteWorkout(workout.id)}
                          className="border border-red-300 text-red-600 px-4 py-2 rounded bg-white"
                        >
                          Delete
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}