"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import {
  ApiError,
  connectConcept2,
  createGoal,
  createWorkout,
  deleteGoal,
  deleteWorkout,
  disconnectConcept2,
  getConcept2,
  getCurrentUser,
  getGoals,
  getWorkouts,
  logoutUser,
  syncConcept2,
  updateConcept2,
  updateGoal,
  updateWorkout,
} from "@/lib/api";
import { toDateString } from "@/lib/training";
import { DEFAULT_PREFERENCES } from "@/lib/units";
import type {
  Concept2Status,
  Goal,
  GoalChanges,
  GoalInput,
  Preferences,
  User,
  Workout,
  WorkoutInput,
} from "@/lib/types";

type AppData = {
  user: User | null;
  preferences: Preferences;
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
  // Null until it's known whether Concept2 is connected.
  concept2: Concept2Status | null;
  connectToConcept2: (token: string, startDate: string) => Promise<boolean>;
  setWeightClass: (weightClass: "H" | "L" | null) => Promise<boolean>;
  syncNow: () => Promise<boolean>;
  disconnectFromConcept2: () => Promise<boolean>;
  // Takes in the account as saved by the settings page.
  updateUser: (user: User) => void;
  logout: () => void;
};

// How often to look for new Concept2 rows while the app is open.
const SYNC_EVERY_MS = 5 * 60 * 1000;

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

export function isLoggedOut(err: unknown) {
  return err instanceof ApiError && err.status === 401;
}

export function errorMessage(err: unknown) {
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
  const [concept2, setConcept2] = useState<Concept2Status | null>(null);
  const lastSync = useRef(0);

  // Take in the result of a sync, and reload what it changed.
  const applySync = useCallback(async (status: Concept2Status) => {
    lastSync.current = Date.now();
    setConcept2(status);
    if (status.changed) {
      const [newWorkouts, newGoals] = await Promise.all([
        getWorkouts(),
        getGoals(),
      ]);
      setWorkouts(newWorkouts);
      setGoals(newGoals);
    }
  }, []);

  useEffect(() => {
    async function load() {
      const [userResult, workoutResult, goalResult] = await Promise.allSettled([
        getCurrentUser(),
        getWorkouts(),
        getGoals(),
      ]);

      if (userResult.status === "rejected") {
        // Only a rejected login sends the user back to the login page. A
        // network or server error leaves them signed in with a message.
        if (isLoggedOut(userResult.reason)) {
          router.push("/login");
        } else {
          setError("Couldn't reach the server. Is the backend running?");
          setLoading(false);
        }
        return;
      }

      setUser(userResult.value);
      setToday(toDateString(new Date()));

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

      try {
        setConcept2(await getConcept2());
      } catch {
        // The Concept2 section stays hidden. Everything else still works.
      }
    }

    load();
  }, [router]);

  // Keep "today" right when the page is left open overnight.
  useEffect(() => {
    const update = () => setToday(toDateString(new Date()));
    window.addEventListener("focus", update);
    return () => window.removeEventListener("focus", update);
  }, []);

  // Look for new Concept2 rows when the app opens, when it comes back into
  // view, and every few minutes while it's open. Problems show in the Concept2
  // section, so a sync nobody asked for never interrupts.
  const connected = concept2?.connected ?? false;
  useEffect(() => {
    if (!connected) return;

    const check = () => {
      const waited = Date.now() - lastSync.current;
      if (document.visibilityState !== "visible" || waited < 60 * 1000) return;
      lastSync.current = Date.now();
      syncConcept2().then(applySync).catch(() => {});
    };

    check();
    const timer = setInterval(check, SYNC_EVERY_MS);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [connected, applySync]);

  // Runs an API call. Shows errors on the page and sends the user to login
  // only if they're no longer logged in.
  async function run(action: () => Promise<void>): Promise<boolean> {
    setError("");

    try {
      await action();
      return true;
    } catch (err) {
      if (isLoggedOut(err)) {
        router.push("/login");
      } else {
        setError(errorMessage(err));
      }
      return false;
    }
  }

  // Auto-tracked goals change whenever workouts change, so reload them.
  async function refreshGoals() {
    try {
      setGoals(await getGoals());
    } catch {
      // Keep the goals already on screen.
    }
  }

  const value: AppData = {
    user,
    preferences: user ?? DEFAULT_PREFERENCES,
    workouts,
    goals,
    today,
    loading,
    error,
    clearError: () => setError(""),

    addWorkout: (data) =>
      run(async () => {
        const created = await createWorkout(data);
        setWorkouts((current) => sortWorkouts([created, ...current]));
        await refreshGoals();
      }),

    editWorkout: (id, data) =>
      run(async () => {
        const updated = await updateWorkout(id, data);
        setWorkouts((current) =>
          sortWorkouts(current.map((w) => (w.id === id ? updated : w)))
        );
        await refreshGoals();
      }),

    removeWorkout: (id) =>
      run(async () => {
        await deleteWorkout(id);
        setWorkouts((current) => current.filter((w) => w.id !== id));
        await refreshGoals();
      }),

    addGoal: (data) =>
      run(async () => {
        const created = await createGoal(data);
        setGoals((current) => [created, ...current]);
      }),

    editGoal: (id, data) =>
      run(async () => {
        const updated = await updateGoal(id, data);
        setGoals((current) => current.map((g) => (g.id === id ? updated : g)));
      }),

    removeGoal: (id) =>
      run(async () => {
        await deleteGoal(id);
        setGoals((current) => current.filter((g) => g.id !== id));
      }),

    concept2,

    connectToConcept2: (token, startDate) =>
      run(async () => {
        await applySync(await connectConcept2({ token, start_date: startDate }));
      }),

    setWeightClass: (weightClass) =>
      run(async () => {
        setConcept2(await updateConcept2({ weight_class: weightClass }));
      }),

    syncNow: () =>
      run(async () => {
        await applySync(await syncConcept2());
      }),

    disconnectFromConcept2: () =>
      run(async () => {
        setConcept2(await disconnectConcept2());
      }),

    updateUser: setUser,

    logout: async () => {
      const done = await run(async () => {
        await logoutUser();
      });
      if (done) router.push("/login");
    },
  };

  return (
    <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>
  );
}
