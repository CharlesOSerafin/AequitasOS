"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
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
import { toDateString } from "@/lib/training";
import type {
  Goal,
  GoalChanges,
  GoalInput,
  User,
  Workout,
  WorkoutInput,
} from "@/lib/types";

type AppData = {
  user: User | null;
  workouts: Workout[];
  goals: Goal[];
  // The user's current day, "YYYY-MM-DD". Empty until the page has loaded.
  today: string;
  loading: boolean;
  error: string;
  clearError: () => void;
  // Each action resolves to true if it worked. If not, `error` says why.
  addWorkout: (data: WorkoutInput) => Promise<boolean>;
  editWorkout: (id: number, data: WorkoutInput) => Promise<boolean>;
  removeWorkout: (id: number) => Promise<boolean>;
  addGoal: (data: GoalInput) => Promise<boolean>;
  editGoal: (id: number, data: GoalChanges) => Promise<boolean>;
  removeGoal: (id: number) => Promise<boolean>;
  logout: () => void;
};

const AppDataContext = createContext<AppData | null>(null);

export function useAppData(): AppData {
  const data = useContext(AppDataContext);
  if (!data) throw new Error("useAppData must be used inside AppDataProvider");
  return data;
}

// Newest training day first, like the API returns them.
function sortWorkouts(workouts: Workout[]): Workout[] {
  return [...workouts].sort(
    (a, b) =>
      b.workout_date.localeCompare(a.workout_date) ||
      b.created_at.localeCompare(a.created_at) ||
      b.id - a.id
  );
}

function errorMessage(err: unknown) {
  return err instanceof Error ? err.message : "Something went wrong";
}

// Loads the signed-in user's data once and shares it between pages.
export function AppDataProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  // Set in the browser after loading, since the server's day can differ.
  const [today, setToday] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      const token = localStorage.getItem("aequitas_token");

      if (!token) {
        router.push("/login");
        return;
      }

      try {
        setUser(await getCurrentUser(token));
      } catch (err) {
        // Only a rejected token sends the user back to login. A network
        // error or server error leaves them signed in with a message.
        if (err instanceof ApiError && err.status === 401) {
          localStorage.removeItem("aequitas_token");
          router.push("/login");
        } else {
          setError("Couldn't reach the server. Is the backend running?");
          setLoading(false);
        }
        return;
      }

      setToday(toDateString(new Date()));

      const [workoutResult, goalResult] = await Promise.allSettled([
        getWorkouts(token),
        getGoals(token),
      ]);

      if (workoutResult.status === "fulfilled") {
        setWorkouts(workoutResult.value);
      } else {
        setError(errorMessage(workoutResult.reason));
      }

      if (goalResult.status === "fulfilled") {
        setGoals(goalResult.value);
      } else {
        setError(errorMessage(goalResult.reason));
      }

      setLoading(false);
    }

    load();
  }, [router]);

  // Keep "today" right when the page is left open overnight.
  useEffect(() => {
    const update = () => setToday(toDateString(new Date()));
    window.addEventListener("focus", update);
    return () => window.removeEventListener("focus", update);
  }, []);

  // Runs an API call with the saved token. Shows errors on the page and
  // sends the user to login only if the token has been rejected.
  async function withToken(
    action: (token: string) => Promise<void>
  ): Promise<boolean> {
    const token = localStorage.getItem("aequitas_token");

    if (!token) {
      router.push("/login");
      return false;
    }

    setError("");

    try {
      await action(token);
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        localStorage.removeItem("aequitas_token");
        router.push("/login");
      } else {
        setError(errorMessage(err));
      }
      return false;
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

  const value: AppData = {
    user,
    workouts,
    goals,
    today,
    loading,
    error,
    clearError: () => setError(""),

    addWorkout: (data) =>
      withToken(async (token) => {
        const created: Workout = await createWorkout(token, data);
        setWorkouts((current) => sortWorkouts([created, ...current]));
        await refreshGoals(token);
      }),

    editWorkout: (id, data) =>
      withToken(async (token) => {
        const updated: Workout = await updateWorkout(token, id, data);
        setWorkouts((current) =>
          sortWorkouts(current.map((w) => (w.id === id ? updated : w)))
        );
        await refreshGoals(token);
      }),

    removeWorkout: (id) =>
      withToken(async (token) => {
        await deleteWorkout(token, id);
        setWorkouts((current) => current.filter((w) => w.id !== id));
        await refreshGoals(token);
      }),

    addGoal: (data) =>
      withToken(async (token) => {
        const created: Goal = await createGoal(token, data);
        setGoals((current) => [created, ...current]);
      }),

    editGoal: (id, data) =>
      withToken(async (token) => {
        const updated: Goal = await updateGoal(token, id, data);
        setGoals((current) => current.map((g) => (g.id === id ? updated : g)));
      }),

    removeGoal: (id) =>
      withToken(async (token) => {
        await deleteGoal(token, id);
        setGoals((current) => current.filter((g) => g.id !== id));
      }),

    logout: () => {
      localStorage.removeItem("aequitas_token");
      router.push("/login");
    },
  };

  return (
    <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>
  );
}
