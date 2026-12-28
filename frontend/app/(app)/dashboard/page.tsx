"use client";

import Link from "next/link";
import { useAppData } from "@/components/AppData";
import { TypeChart, WeeklyChart } from "@/components/Charts";
import Figure from "@/components/Figure";
import GoalProgress from "@/components/GoalProgress";
import { bestLifts } from "@/lib/lifting";
import { formatDistance, fromMeters } from "@/lib/units";
import { effortOf, formatDate, summarizeLoad, weeklyTotals, workoutLoad } from "@/lib/training";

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
  const rpes = workouts.flatMap((workout) => effortOf(workout) ?? []);
  const averageRpe =
    rpes.length > 0 ? rpes.reduce((sum, rpe) => sum + rpe, 0) / rpes.length : 0;

  const lifts = bestLifts(workouts, preferences.weight_unit);

  const counts: Record<string, number> = {};
  for (const workout of workouts) {
    counts[workout.workout_type] = (counts[workout.workout_type] || 0) + 1;
  }
  const typeCounts = Object.entries(counts)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  return (
    <>
      <h1 className="sr-only">Dashboard</h1>

      {workouts.length === 0 ? (
        <div className="card flex flex-wrap items-center justify-between gap-4 p-4">
          <p className="text-muted">
            Log your first workout and your training will show up here.
          </p>
          <Link href="/workouts" className="button button-primary">
            Log a workout
          </Link>
        </div>
      ) : (
        <section className="on-brand grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 rounded-xl bg-brand p-4 text-white sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:gap-x-10 sm:px-6">
          <div className="max-sm:col-span-2">
            <p className="text-xl font-bold sm:text-2xl">{load.status}</p>
            {load.changePercent !== null && (
              <p className="text-sm text-white/80">
                {load.changePercent >= 0 ? "+" : "−"}
                {Math.abs(load.changePercent).toFixed(0)}% against your average
              </p>
            )}
          </div>
          <dl className="flex gap-4 sm:gap-8">
            <Figure
              large
              label="7-day load"
              value={load.last7.toFixed(0)}
            />
            <Figure
              large
              label="Average week"
              value={
                load.averageWeek === null ? "–" : load.averageWeek.toFixed(0)
              }
            />
          </dl>
          <Link
            href="/workouts"
            className="button border-white bg-white text-[#0e3a5a] max-sm:px-3"
          >
            Log workout
          </Link>
        </section>
      )}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {workouts.length > 0 && (
          <>
            <WeeklyChart
              title="Weekly load"
              data={weeks.map(({ week, load }) => ({ week, value: load }))}
              name="Load"
              color="var(--chart)"
              format={(value) => value.toFixed(0)}
            />
            <WeeklyChart
              title="Weekly distance"
              data={weeks.map(({ week, distanceMeters }) => ({
                week,
                value: fromMeters(distanceMeters, unit),
              }))}
              name="Distance"
              color="var(--good)"
              format={(value) => `${value.toFixed(1)} ${unit}`}
            />
          </>
        )}

        {goals.length > 0 && (
          <section className="card card-wide min-w-0 p-4 md:max-lg:col-span-2">
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-bold">Goals</h2>
              <Link
                href="/goals"
                className="-my-3 py-3 text-sm font-semibold text-primary"
              >
                Manage goals
              </Link>
            </div>
            <ul className="divide-y divide-line">
              {goals.map((goal) => (
                <li key={goal.id} className="py-3 last:pb-0">
                  <GoalProgress goal={goal} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {lifts.length > 0 && (
        <section className="card card-wide space-y-2 p-4">
          <h2 className="font-bold">Best lifts</h2>
          <table className="w-full">
            <thead className="text-left text-sm text-muted">
              <tr>
                <th className="pb-1 font-medium">Exercise</th>
                <th className="pb-1 pl-3 font-medium">Heaviest</th>
                <th className="pb-1 pl-3 text-right font-medium">
                  Est. 1 rep max
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {lifts.map(({ exercise, best, day, oneRepMax }) => (
                <tr key={exercise} className="align-top">
                  <td className="py-2 font-semibold wrap-anywhere">{exercise}</td>
                  <td className="py-2 pl-3 font-bold tabular-nums">
                    {best}
                    <span className="block text-sm font-normal text-muted">
                      {formatDate(day)}
                    </span>
                  </td>
                  <td className="py-2 pl-3 text-right font-bold tabular-nums">
                    {oneRepMax ?? "–"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-sm text-muted">
            The 1 rep max is estimated from your sets of 12 reps or fewer.
          </p>
        </section>
      )}

      {workouts.length > 0 && (
        <section className="card card-wide grid gap-x-10 gap-y-4 p-4 md:grid-cols-2">
          <div className="space-y-3">
            <h2 className="font-bold">All time</h2>
            <dl className="grid grid-cols-3 gap-x-4 gap-y-3">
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
          </div>
          <div className="min-w-0 space-y-1">
            <h3 className="font-bold">Workouts by type</h3>
            <TypeChart data={typeCounts} />
          </div>
        </section>
      )}

      {workouts.length > 0 && (
        <p className="text-sm text-muted">
          Load is minutes × RPE, typed or estimated. Workouts with neither count
          as RPE 1. The average week covers the last 28 days. This compares your
          own numbers and isn&apos;t medical advice.
        </p>
      )}
    </>
  );
}
