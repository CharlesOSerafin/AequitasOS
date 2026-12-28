"use client";

import Link from "next/link";
import { useAppData } from "@/components/AppData";
import { TypeChart, WeeklyChart } from "@/components/Charts";
import Figure from "@/components/Figure";
import GoalProgress from "@/components/GoalProgress";
import { formatDistance, fromMeters } from "@/lib/units";
import { summarizeLoad, weeklyTotals, workoutLoad } from "@/lib/training";

export default function DashboardPage() {
  const { workouts, goals, today, preferences } = useAppData();
  const unit = preferences.distance_unit;

  // Until today is known there is nothing to compare against.
  if (!today) return null;

  const load = summarizeLoad(workouts, today);
  const weeks = weeklyTotals(workouts, today, preferences.week_start);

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
        <p className="card card-wide p-4 text-muted sm:p-6">
          Log your first workout and your training will show up here.
        </p>
      ) : (
        <>
          <section className="space-y-2">
            <div className="flex flex-col gap-5 rounded-xl bg-brand p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:p-6">
              <div>
                <p className="eyebrow text-white/80">Last 7 days vs average</p>
                <p className="mt-1 text-2xl font-bold sm:text-3xl">
                  {load.status}
                </p>
                {load.changePercent !== null && (
                  <p className="mt-1 text-white/80">
                    {load.changePercent >= 0 ? "+" : "−"}
                    {Math.abs(load.changePercent).toFixed(0)}%
                  </p>
                )}
              </div>
              <dl className="flex gap-8 sm:gap-10 sm:text-right">
                <Figure
                  large
                  label="Load, last 7 days"
                  value={load.last7.toFixed(0)}
                />
                <Figure
                  large
                  label="Average week, last 28 days"
                  value={
                    load.averageWeek === null
                      ? "–"
                      : load.averageWeek.toFixed(0)
                  }
                />
              </dl>
            </div>

            <p className="text-sm text-muted">
              Load is minutes × RPE. Workouts without an RPE count as RPE 1.
              This compares your own numbers and isn&apos;t medical advice.
            </p>
          </section>

          <div className="grid gap-4 md:grid-cols-2">
            <section className="card card-wide min-w-0 space-y-4 p-4 sm:p-6">
              <div>
                <h2 className="text-lg font-bold">Weekly training load</h2>
                <p className="text-sm text-muted">
                  Weeks start on{" "}
                  {preferences.week_start === "sunday" ? "Sunday" : "Monday"}. The last bar is this week so far.
                </p>
              </div>
              <WeeklyChart
                data={weeks.map(({ week, load }) => ({ week, value: load }))}
                name="Load"
                color="var(--chart)"
                format={(value) => value.toFixed(0)}
              />
            </section>

            <section className="card card-wide min-w-0 space-y-4 p-4 sm:p-6">
              <div>
                <h2 className="text-lg font-bold">Weekly distance</h2>
                <p className="text-sm text-muted">{unit === "mi" ? "Miles" : "Kilometers"} per week.</p>
              </div>
              <WeeklyChart
                data={weeks.map(({ week, distanceMeters }) => ({
                  week,
                  value: fromMeters(distanceMeters, unit),
                }))}
                name="Distance"
                color="var(--good)"
                format={(value) => `${value.toFixed(1)} ${unit}`}
              />
            </section>
          </div>
        </>
      )}

      {goals.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-lg font-bold">Goals</h2>
            <Link href="/goals" className="py-2 font-semibold text-primary">
              Manage goals
            </Link>
          </div>
          <ul className="grid items-start gap-4 md:grid-cols-2">
            {goals.map((goal) => (
              <li key={goal.id} className="card card-wide p-4 sm:p-6">
                <GoalProgress goal={goal} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {workouts.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-bold">All time</h2>
          <dl className="card card-wide grid grid-cols-2 gap-x-4 gap-y-5 p-4 sm:grid-cols-5 sm:p-6">
            <Figure label="Workouts" value={String(workouts.length)} />
            <Figure
              label="Distance"
              value={formatDistance(totalMeters, unit, 1)}
            />
            <Figure
              label="Time"
              value={`${(totalMinutes / 60).toFixed(1)} h`}
            />
            <Figure
              label="Average RPE"
              value={averageRpe ? averageRpe.toFixed(1) : "–"}
            />
            <Figure label="Load" value={totalLoad.toFixed(0)} />
          </dl>
          <div className="card card-wide space-y-4 p-4 sm:p-6">
            <h3 className="font-bold">Workouts by type</h3>
            <TypeChart data={typeCounts} />
          </div>
        </section>
      )}
    </>
  );
}
