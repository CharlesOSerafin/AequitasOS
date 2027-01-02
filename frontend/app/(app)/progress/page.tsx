"use client";

import { useState } from "react";
import Link from "next/link";
import { useAppData } from "@/components/AppData";
import { TypeChart, WeeklyChart } from "@/components/Charts";
import Figure from "@/components/Figure";
import GoalsCard from "@/components/GoalsCard";
import TestsCard from "@/components/TestsCard";
import EventsCard from "@/components/plan/EventsCard";
import { bestLifts } from "@/lib/lifting";
import { formatDistance, fromMeters, unitFor } from "@/lib/units";
import { DISTANCE_TYPES } from "@/lib/types";
import { effortOf, formatDate, summarizeLoad, weeklyTotals, workoutLoad } from "@/lib/training";

export default function ProgressPage() {
  const { workouts, today, preferences } = useAppData();
  // Null until the user picks one.
  const [picked, setPicked] = useState<string | null>(null);

  // Until today is known there is nothing to compare against.
  if (!today) return null;

  const load = summarizeLoad(workouts, today);
  const weeks = weeklyTotals(workouts, today, preferences.week_start);

  // Each sport has its own unit, so their distances stay apart.
  const distances = DISTANCE_TYPES.map((type) => ({
    type,
    name: type[0].toUpperCase() + type.slice(1),
    meters: workouts.reduce(
      (sum, w) =>
        sum + (w.workout_type === type ? (w.distance_meters ?? 0) : 0),
      0
    ),
    count: workouts.filter((w) => w.workout_type === type).length,
  }))
    .filter(({ meters }) => meters > 0)
    .sort((a, b) => b.count - a.count);
  const sport = picked ?? distances[0]?.type ?? "rowing";
  const unit = unitFor(sport, preferences);
  const weeksOfSport = weeklyTotals(
    workouts.filter((w) => w.workout_type === sport),
    today,
    preferences.week_start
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
      <h1 className="sr-only">Progress</h1>

      {workouts.length === 0 ? (
        <section className="card card-wide flex items-center justify-between gap-4 p-4">
          <p className="text-muted">No workouts yet</p>
          <Link href="/log" className="button button-primary">
            Log a workout
          </Link>
        </section>
      ) : (
        <div className="grid gap-2 sm:gap-4 md:grid-cols-2">
          <WeeklyChart
            title="Training load"
            data={weeks.map(({ week, load }) => ({ week, value: load }))}
            name="Load"
            format={(value) => value.toFixed(0)}
          >
            <Figure label="Last 7 days" value={load.last7.toFixed(0)} />
            {load.averageWeek !== null && (
              <Figure label="Usual week" value={load.averageWeek.toFixed(0)} />
            )}
          </WeeklyChart>
          <WeeklyChart
            title="Distance"
            data={weeksOfSport.map(({ week, distanceMeters }) => ({
              week,
              value: fromMeters(distanceMeters, unit),
            }))}
            name="Distance"
            format={(value) =>
              `${value.toLocaleString(undefined, { maximumFractionDigits: unit === "m" ? 0 : 1 })} ${unit}`
            }
            choice={
              <div role="group" aria-label="Sport" className="-my-2 flex">
                {distances.map(({ type, name }) => (
                  <button
                    key={type}
                    aria-pressed={type === sport}
                    onClick={() => setPicked(type)}
                    className={`min-h-9 cursor-pointer rounded-full px-3 text-sm font-semibold ${
                      type === sport ? "bg-track" : "text-muted"
                    }`}
                  >
                    {name}
                  </button>
                ))}
              </div>
            }
          />
        </div>
      )}

      <div className="grid items-start gap-2 sm:gap-4 md:grid-cols-2">
        <TestsCard />
        <div className="grid gap-2 sm:gap-4">
          <GoalsCard />
          <EventsCard />
        </div>
      </div>

      {lifts.length > 0 && (
        <section className="card card-wide space-y-2 p-4">
          <h2 className="font-semibold">Best lifts</h2>
          <table className="w-full">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="pb-1 font-medium">Exercise</th>
                <th className="pb-1 pl-3 font-medium">Heaviest</th>
                <th className="pb-1 pl-3 text-right font-medium">
                  Est. 1RM
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {lifts.map(({ exercise, best, day, oneRepMax }) => (
                <tr key={exercise} className="align-top">
                  <td className="py-2 font-semibold wrap-anywhere">{exercise}</td>
                  <td className="py-2 pl-3 font-semibold tabular-nums">
                    {best}
                    <span className="block text-sm font-normal text-muted">
                      {formatDate(day)}
                    </span>
                  </td>
                  <td className="py-2 pl-3 text-right font-semibold tabular-nums">
                    {oneRepMax ?? "–"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {workouts.length > 0 && (
        <section className="card card-wide grid gap-x-10 gap-y-4 p-4 md:grid-cols-2">
          <div className="space-y-3">
            <h2 className="font-semibold">All time</h2>
            <dl className="grid grid-cols-3 gap-x-4 gap-y-3">
              <Figure label="Workouts" value={String(workouts.length)} />
              {distances.map(({ type, name, meters }) => {
                const its = unitFor(type, preferences);
                return (
                  <Figure
                    key={type}
                    label={name}
                    value={formatDistance(meters, its, its === "m" ? 0 : 1)}
                  />
                );
              })}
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
            <h3 className="font-semibold">Workouts by type</h3>
            <TypeChart data={typeCounts} />
          </div>
        </section>
      )}

      {workouts.length > 0 && (
        <p className="pt-2 text-xs text-muted">
          Load is minutes × RPE. Not medical advice.
        </p>
      )}
    </>
  );
}
