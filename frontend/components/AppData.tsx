"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import {
  ApiError,
  answerEstimate,
  connectConcept2,
  connectGarmin,
  createGoal,
  createWorkout,
  deleteGoal,
  deleteWorkout,
  deleteWorkoutOnExit,
  disconnectConcept2,
  disconnectGarmin,
  getConcept2,
  getCurrentUser,
  getGarmin,
  getGoals,
  getWorkouts,
  isUnreachable,
  logoutUser,
  syncConcept2,
  syncGarmin,
  updateAccount,
  updateConcept2,
  updateGoal,
  updateWorkout,
} from "@/lib/api";
import { isSaved } from "@/lib/check";
import { saveDraft } from "@/lib/draft";
import { clearLast, readLast, writeLast } from "@/lib/lastLoaded";
import { toDateString } from "@/lib/training";
import { DEFAULT_PREFERENCES } from "@/lib/units";
import type {
  Concept2Status,
  EffortProfile,
  EstimateAnswer,
  GarminStatus,
  Goal,
  GoalChanges,
  GoalInput,
  Preferences,
  TrainingWeek,
  User,
  Workout,
  WorkoutInput,
} from "@/lib/types";

// A short message that something worked. It goes away on its own.
export type Notice = { id: number; text: string; undo?: () => void };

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
  notice: Notice | null;
  notify: (text: string) => void;
  // Set while the server can't be reached. `since` is when what's on screen
  // was loaded, or null if there's nothing to show.
  offline: { since: string | null } | null;
  retry: () => Promise<void>;
  // Each action resolves to true if it worked. If not, `error` says why.
  addWorkout: (data: WorkoutInput) => Promise<boolean>;
  editWorkout: (id: number, data: WorkoutInput) => Promise<boolean>;
  // Takes it off the screen, and deletes it once the time to undo is over.
  removeWorkout: (id: number) => void;
  // Says how a workout felt next to its estimated RPE. Null takes it back.
  saveAnswer: (id: number, answer: EstimateAnswer | null) => Promise<boolean>;
  addGoal: (data: GoalInput) => Promise<boolean>;
  editGoal: (id: number, data: GoalChanges) => Promise<boolean>;
  removeGoal: (id: number) => Promise<boolean>;
  // Null until it's known whether Concept2 is connected.
  concept2: Concept2Status | null;
  connectToConcept2: (token: string, startDate: string) => Promise<boolean>;
  setWeightClass: (weightClass: "H" | "L" | null) => Promise<boolean>;
  syncNow: () => Promise<boolean>;
  disconnectFromConcept2: () => Promise<boolean>;
  // Null until it's known whether Garmin is connected.
  garmin: GarminStatus | null;
  connectToGarmin: (apiKey: string, startDate: string) => Promise<boolean>;
  syncGarminNow: () => Promise<boolean>;
  disconnectFromGarmin: () => Promise<boolean>;
  // Loads workouts and goals again, after a change made outside these actions.
  refresh: () => Promise<void>;
  // Whether the app couldn't find out if Concept2 or Garmin is connected.
  appCheckFailed: boolean;
  retryAppCheck: () => Promise<void>;
  // Takes in the account as saved by the settings page.
  updateUser: (user: User) => void;
  saveEffortProfile: (
    profile: Partial<EffortProfile & TrainingWeek>
  ) => Promise<boolean>;
  logout: () => void;
};

// How often to look for new workouts elsewhere while the app is open.
const SYNC_EVERY_MS = 5 * 60 * 1000;

const RETRY_EVERY_MS = 30 * 1000;
const NOTICE_MS = 4 * 1000;
const UNDO_MS = 8 * 1000;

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
  const [garmin, setGarmin] = useState<GarminStatus | null>(null);
  const [appCheckFailed, setAppCheckFailed] = useState(false);
  const lastSync = useRef(0);
  const [offline, setOffline] = useState<AppData["offline"]>(null);
  // Whether everything on screen came from the server.
  const [fresh, setFresh] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  // Deleted here, but not on the server yet.
  const [leaving, setLeaving] = useState<number[]>([]);
  const deletions = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  // The newest workout before a save that got no answer.
  const unsure = useRef<number | null>(null);

  const show = useCallback((text: string, undo?: () => void) => {
    setNotice({ id: Date.now() + Math.random(), text, undo });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(
      () => setNotice(null),
      notice.undo ? UNDO_MS : NOTICE_MS
    );
    return () => clearTimeout(timer);
  }, [notice]);

  // Reload what a sync changed.
  const reloadAfterSync = useCallback(async (status: { changed: boolean }) => {
    lastSync.current = Date.now();
    if (status.changed) {
      const [newWorkouts, newGoals] = await Promise.all([
        getWorkouts(),
        getGoals(),
      ]);
      setWorkouts(newWorkouts);
      setGoals(newGoals);
    }
  }, []);

  const applyConcept2 = useCallback(
    async (status: Concept2Status) => {
      setConcept2(status);
      await reloadAfterSync(status);
    },
    [reloadAfterSync]
  );

  const applyGarmin = useCallback(
    async (status: GarminStatus) => {
      setGarmin(status);
      await reloadAfterSync(status);
    },
    [reloadAfterSync]
  );

  const checkApps = useCallback(async () => {
    const [concept2Result, garminResult] = await Promise.allSettled([
      getConcept2(),
      getGarmin(),
    ]);
    if (concept2Result.status === "fulfilled") {
      setConcept2(concept2Result.value);
    }
    if (garminResult.status === "fulfilled") {
      setGarmin(garminResult.value);
    }
    setAppCheckFailed(
      concept2Result.status === "rejected" || garminResult.status === "rejected"
    );
  }, []);

  const load = useCallback(async () => {
    const [userResult, workoutResult, goalResult] = await Promise.allSettled([
      getCurrentUser(),
      getWorkouts(),
      getGoals(),
    ]);

    if (userResult.status === "rejected") {
      // Only a rejected login sends the user back to the login page. A
      // network or server error leaves them signed in with a message.
      if (isLoggedOut(userResult.reason)) {
        clearLast();
        router.push("/login");
      } else {
        // Show what was loaded last time, if there is any.
        const last = readLast();
        if (last) {
          setUser(last.user);
          setWorkouts(last.workouts);
          setGoals(last.goals);
        }
        setFresh(false);
        setOffline({ since: last?.at ?? null });
        setToday(toDateString(new Date()));
        setLoading(false);
        setAppCheckFailed(true);
      }
      return;
    }

    setOffline(null);
    setFresh(
      workoutResult.status === "fulfilled" && goalResult.status === "fulfilled"
    );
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

    // If this fails, each app's section says so. Everything else still works.
    await checkApps();
  }, [router, checkApps]);

  useEffect(() => {
    async function start() {
      await load();
    }

    start();
  }, [load]);

  useEffect(() => {
    if (user && fresh) writeLast({ user, workouts, goals });
  }, [user, workouts, goals, fresh]);

  // Look again on its own while the server is away.
  useEffect(() => {
    if (!offline) return;
    const timer = setInterval(load, RETRY_EVERY_MS);
    window.addEventListener("focus", load);
    window.addEventListener("online", load);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", load);
      window.removeEventListener("online", load);
    };
  }, [offline, load]);

  // Closing the app is no way to undo, so finish what was deleted.
  useEffect(() => {
    const waiting = deletions.current;
    const finish = () => {
      for (const [id, timer] of waiting) {
        clearTimeout(timer);
        deleteWorkoutOnExit(id);
      }
      waiting.clear();
    };
    window.addEventListener("pagehide", finish);
    return () => window.removeEventListener("pagehide", finish);
  }, []);

  // Keep "today" right when the page is left open overnight.
  useEffect(() => {
    const update = () => setToday(toDateString(new Date()));
    window.addEventListener("focus", update);
    return () => window.removeEventListener("focus", update);
  }, []);

  // Look for new Concept2 rows and Garmin workouts when the app opens, when it
  // comes back into view, and every few minutes while it's open. Problems show
  // in each one's section, so a sync nobody asked for never interrupts.
  const concept2Connected = concept2?.connected ?? false;
  const garminConnected = garmin?.connected ?? false;
  useEffect(() => {
    if (!concept2Connected && !garminConnected) return;

    const syncAll = async () => {
      if (concept2Connected) {
        await syncConcept2().then(applyConcept2).catch(() => {});
      }
      if (garminConnected) {
        await syncGarmin().then(applyGarmin).catch(() => {});
      }
    };

    const check = () => {
      const waited = Date.now() - lastSync.current;
      if (document.visibilityState !== "visible" || waited < 60 * 1000) return;
      lastSync.current = Date.now();
      syncAll();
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
  }, [concept2Connected, garminConnected, applyConcept2, applyGarmin]);

  // Runs an API call. Shows errors on the page and sends the user to login
  // only if they're no longer logged in.
  async function run(action: () => Promise<void>): Promise<boolean> {
    setError("");

    try {
      await action();
      return true;
    } catch (err) {
      if (isLoggedOut(err)) {
        clearLast();
        router.push("/login");
      } else {
        setError(errorMessage(err));
      }
      return false;
    }
  }

  // One change can move auto-tracked goals and the estimated RPE of other
  // workouts, so reload both.
  async function refresh() {
    try {
      const [newWorkouts, newGoals] = await Promise.all([
        getWorkouts(),
        getGoals(),
      ]);
      setWorkouts(newWorkouts);
      setGoals(newGoals);
    } catch {
      // Keep what's already on screen.
    }
  }

  async function finishDelete(id: number): Promise<boolean> {
    clearTimeout(deletions.current.get(id));
    deletions.current.delete(id);
    const done = await run(async () => {
      await deleteWorkout(id);
      setWorkouts((current) => current.filter((w) => w.id !== id));
      await refresh();
    });
    // If it didn't work, this brings the workout back.
    setLeaving((current) => current.filter((n) => n !== id));
    return done;
  }

  const shownWorkouts = useMemo(
    () => workouts.filter((w) => !leaving.includes(w.id)),
    [workouts, leaving]
  );

  const value: AppData = {
    user,
    preferences: user ?? DEFAULT_PREFERENCES,
    workouts: shownWorkouts,
    goals,
    today,
    loading,
    error,
    clearError: () => setError(""),
    notice,
    notify: show,
    offline,
    retry: load,

    addWorkout: (data) =>
      run(async () => {
        if (unsure.current !== null) {
          // The last try may have been saved without the answer getting here.
          const found = await getWorkouts();
          setWorkouts(found);
          const saved = isSaved(data, found, unsure.current);
          unsure.current = null;
          if (saved) return show("Workout saved");
        }
        try {
          const created = await createWorkout(data);
          setWorkouts((current) => sortWorkouts([created, ...current]));
        } catch (err) {
          if (isUnreachable(err)) {
            unsure.current = Math.max(0, ...workouts.map((w) => w.id));
          }
          throw err;
        }
        show("Workout saved");
        await refresh();
      }),

    editWorkout: (id, data) =>
      run(async () => {
        const updated = await updateWorkout(id, data);
        setWorkouts((current) =>
          sortWorkouts(current.map((w) => (w.id === id ? updated : w)))
        );
        show("Changes saved");
        await refresh();
      }),

    removeWorkout: (id) => {
      setLeaving((current) => [...current, id]);
      deletions.current.set(
        id,
        setTimeout(() => finishDelete(id), UNDO_MS)
      );
      show("Workout deleted", () => {
        clearTimeout(deletions.current.get(id));
        deletions.current.delete(id);
        setLeaving((current) => current.filter((n) => n !== id));
        setNotice(null);
      });
    },

    saveAnswer: (id, answer) =>
      run(async () => {
        const updated = await answerEstimate(id, answer);
        setWorkouts((current) =>
          current.map((w) => (w.id === id ? updated : w))
        );
        await refresh();
      }),

    addGoal: (data) =>
      run(async () => {
        const created = await createGoal(data);
        setGoals((current) => [created, ...current]);
        show("Goal saved");
      }),

    editGoal: (id, data) =>
      run(async () => {
        const updated = await updateGoal(id, data);
        setGoals((current) => current.map((g) => (g.id === id ? updated : g)));
        show("Changes saved");
      }),

    removeGoal: (id) =>
      run(async () => {
        await deleteGoal(id);
        setGoals((current) => current.filter((g) => g.id !== id));
        show("Goal deleted");
      }),

    concept2,

    connectToConcept2: (token, startDate) =>
      run(async () => {
        await applyConcept2(await connectConcept2({ token, start_date: startDate }));
      }),

    setWeightClass: (weightClass) =>
      run(async () => {
        setConcept2(await updateConcept2({ weight_class: weightClass }));
      }),

    syncNow: () =>
      run(async () => {
        await applyConcept2(await syncConcept2());
      }),

    disconnectFromConcept2: () =>
      run(async () => {
        setConcept2(await disconnectConcept2());
      }),

    garmin,

    connectToGarmin: (apiKey, startDate) =>
      run(async () => {
        await applyGarmin(
          await connectGarmin({ api_key: apiKey, start_date: startDate })
        );
      }),

    syncGarminNow: () =>
      run(async () => {
        await applyGarmin(await syncGarmin());
      }),

    disconnectFromGarmin: () =>
      run(async () => {
        setGarmin(await disconnectGarmin());
      }),

    refresh,

    appCheckFailed,

    retryAppCheck: async () => {
      // With no user, nothing else on the page loaded either.
      if (user) return checkApps();
      setError("");
      await load();
    },

    updateUser: setUser,

    saveEffortProfile: (profile) =>
      run(async () => {
        setUser(await updateAccount(profile));
        await refresh();
      }),

    logout: async () => {
      const done = await run(async () => {
        await Promise.all([...deletions.current.keys()].map(finishDelete));
        await logoutUser();
        clearLast();
        if (user) saveDraft(user.email, null);
      });
      if (done) router.push("/");
    },
  };

  return (
    <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>
  );
}
