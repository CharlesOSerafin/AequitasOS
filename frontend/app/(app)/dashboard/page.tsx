"use client";

import Link from "next/link";
import { useAppData } from "@/components/AppData";
import { TypeChart, WeeklyChart } from "@/components/Charts";
import GoalProgress from "@/components/GoalProgress";
import { summarizeLoad, weeklyTotals, workoutLoad } from "@/lib/training";

function Stat({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail?: string;
}) {
  return (
    <div className="card p-4 sm:p-5">
      <p className="text-sm text-muted">{label}</p>
      <p className="text-xl font-bold sm:text-2xl">{value}</p>
      {detail && <p className="text-sm text-muted">{detail}</p>}
    </div>
  );
}

export default function DashboardPage() {
  const { workouts, goals, today } = useAppData();

  // Until today is known there is nothing to compare against.
  if (!today) return null;

  const load = summarizeLoad(workouts, today);
  const weeks = weeklyTotals(workouts, today);

  const totalMeters = workouts.reduce(
    (sum, workout) => sum + (workout.distance_meters || 0),
    0
  );
  const totalMinutes = workouts.reduce(
    (sum, workout) => sum + workout.duration_minutes,
    0
  );
  const totalLoad = workouts.reduce(
    (sum, workout) => sum + workoutLoad(workout),
    0
  );
  const rpes = workouts.flatMap((workout) => workout.intensity_rpe || []);
  const averageRpe =
    rpes.length > 0 ? rpes.reduce((sum, rpe) => sum + rpe, 0) / rpes.length : 0;

  const counts: Record<string, number> = {};
  for (const workout of workouts) {
    counts[workout.workout_type] = (counts[workout.workout_type] || 0) + 1;
  }
  const typeCounts = Object.entries(counts)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <Link href="/workouts" className="button button-primary">
          Log a workout
        </Link>
      </div>

      {workouts.length === 0 ? (
        <p className="card p-4 text-muted sm:p-6">
          Log your first workout and your training will show up here.
        </p>
      ) : (
        <>
          <section className="space-y-2">
            <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3">
              <Stat label="Load, last 7 days" value={load.last7.toFixed(0)} />
              <Stat
                label="Average week, last 28 days"
                value={
                  load.averageWeek === null ? "–" : load.averageWeek.toFixed(0)
                }
              />
              <div className="col-span-2 md:col-span-1">
                <Stat
                  label="Last 7 days vs average"
                  value={load.status}
                  detail={
                    load.changePercent === null
                      ? undefined
                      : `${load.changePercent >= 0 ? "+" : "−"}${Math.abs(
                          load.changePercent
                        ).toFixed(0)}%`
                  }
                />
              </div>
            </div>

            <p className="text-sm text-muted">
              Load is minutes × RPE. Workouts without an RPE count as RPE 1.
              This compares your own numbers and isn&apos;t medical advice.
            </p>
          </section>

          <div className="grid gap-4 md:grid-cols-2">
            <section className="card min-w-0 space-y-4 p-4 sm:p-6">
              <div>
                <h2 className="text-lg font-semibold">Weekly training load</h2>
                <p className="text-sm text-muted">
                  Weeks start on Monday. The last bar is this week so far.
                </p>
              </div>
              <WeeklyChart
                weeks={weeks}
                dataKey="load"
                name="Load"
                format={(value) => value.toFixed(0)}
              />
            </section>

            <section className="card min-w-0 space-y-4 p-4 sm:p-6">
              <div>
                <h2 className="text-lg font-semibold">Weekly distance</h2>
                <p className="text-sm text-muted">Kilometers per week.</p>
              </div>
              <WeeklyChart
                weeks={weeks}
                dataKey="distanceKm"
                name="Distance"
                format={(value) => `${value.toFixed(1)} km`}
              />
            </section>
          </div>
        </>
      )}

      {goals.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-lg font-semibold">Goals</h2>
            <Link href="/goals" className="py-2 underline">
              Manage goals
            </Link>
          </div>
          <ul className="grid items-start gap-4 md:grid-cols-2">
            {goals.map((goal) => (
              <li key={goal.id} className="card p-4 sm:p-6">
                <GoalProgress goal={goal} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {workouts.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">All time</h2>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-5">
            <Stat label="Workouts" value={String(workouts.length)} />
            <Stat
              label="Distance"
              value={`${(totalMeters / 1000).toFixed(1)} km`}
            />
            <Stat
              label="Time"
              value={`${(totalMinutes / 60).toFixed(1)} h`}
            />
            <Stat
              label="Average RPE"
              value={averageRpe ? averageRpe.toFixed(1) : "–"}
            />
            <Stat label="Load" value={totalLoad.toFixed(0)} />
          </div>
          <div className="card space-y-4 p-4 sm:p-6">
            <h3 className="font-semibold">Workouts by type</h3>
            <TypeChart data={typeCounts} />
          </div>
        </section>
      )}
    </>
  );
}
