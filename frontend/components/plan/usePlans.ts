import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { errorMessage, isLoggedOut, useAppData } from "@/components/AppData";
import { getPlans, isUnreachable } from "@/lib/api";
import { readLastPlans, writeLastPlans } from "@/lib/lastLoaded";
import { addDays } from "@/lib/training";
import type { PlannedWorkout, PlanWeek } from "@/lib/types";

const HARD_RPE = 6;
// Minutes times RPE, about 10 easy minutes.
const NOTICEABLE_LOAD = 30;

// Whether a change leaves the days after it with too much, or without a hard
// session that could still fit.
function matters(before: PlannedWorkout, now: PlannedWorkout) {
  const added = now.minutes * now.rpe - before.minutes * before.rpe;
  const wasHard = before.rpe >= HARD_RPE && now.rpe < HARD_RPE;
  return added >= NOTICEABLE_LOAD || wasHard;
}

export type Plans = ReturnType<typeof usePlans>;

// Loads that many weeks of the plan from `start`, a Monday. Until new ones
// have loaded, the ones before are still in `weeks`.
export function usePlans(start: string, count: number) {
  const router = useRouter();
  const { user, workouts, today } = useAppData();
  const [weeks, setWeeks] = useState<PlanWeek[]>([]);
  const [error, setError] = useState("");
  // The week that a change was made in, to offer adjusting the rest of it.
  const [offer, setOffer] = useState<string | null>(null);

  const fail = useCallback(
    (err: unknown) => {
      if (isLoggedOut(err)) router.push("/login");
      else setError(errorMessage(err));
    },
    [router]
  );

  // Logged workouts tick off the plan, so look again when they change.
  useEffect(() => {
    if (!start) return;
    let current = true;
    getPlans(start, count, today)
      .then((found) => {
        if (!current) return;
        setWeeks(found);
        setError("");
        writeLastPlans(found);
      })
      .catch((err) => {
        if (!current) return;
        const last = isUnreachable(err) ? readLastPlans(start, count) : null;
        if (last) setWeeks(last);
        else fail(err);
      });
    return () => {
      current = false;
    };
  }, [start, count, today, user, workouts, fail]);

  // Makes a change, then loads the plan again.
  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setError("");
    try {
      await action();
      setWeeks(await getPlans(start, count, today));
      return true;
    } catch (err) {
      fail(err);
      return false;
    }
  }

  // The same for one planned workout.
  async function change(
    workout: PlannedWorkout,
    week: string,
    action: () => Promise<PlannedWorkout>
  ): Promise<boolean> {
    let now = workout;
    const done = await run(async () => {
      now = await action();
    });
    if (!done) return false;
    // Nothing is left to adjust on the last day of the week.
    const daysLeft = addDays(today, 1) < addDays(week, 7);
    if (!now.changed) setOffer(null);
    else if (daysLeft && matters(workout, now)) setOffer(week);
    return true;
  }

  // Planning again can use the days that were paused.
  async function endPause(plan: PlanWeek, action: () => Promise<unknown>) {
    if (!(await run(action))) return;
    const week = plan.week_start;
    if (plan.planned && addDays(today, 1) < addDays(week, 7) && week <= today) {
      setOffer(week);
    }
  }

  const dismissOffer = () => setOffer(null);

  return { weeks, error, run, change, endPause, offer, dismissOffer };
}
