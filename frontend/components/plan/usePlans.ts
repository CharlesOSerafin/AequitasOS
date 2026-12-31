import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { errorMessage, isLoggedOut, useAppData } from "@/components/AppData";
import { getPlans } from "@/lib/api";
import type { PlanWeek } from "@/lib/types";

// Loads that many weeks of the plan from `start`, a Monday. Until new ones
// have loaded, the ones before are still in `weeks`.
export function usePlans(start: string, count: number) {
  const router = useRouter();
  const { user, workouts, today } = useAppData();
  const [weeks, setWeeks] = useState<PlanWeek[]>([]);
  const [error, setError] = useState("");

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
        if (current) setWeeks(found);
      })
      .catch((err) => {
        if (current) fail(err);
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

  return { weeks, error, run };
}
