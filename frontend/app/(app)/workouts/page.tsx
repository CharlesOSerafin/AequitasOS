"use client";

import { useState } from "react";
import Link from "next/link";
import { useAppData } from "@/components/AppData";
import EditButton from "@/components/EditButton";
import WorkoutForm from "@/components/WorkoutForm";
import WorkoutIcon, { typeColor } from "@/components/WorkoutIcon";
import { formatDate } from "@/lib/training";
import type { Workout } from "@/lib/types";

const CONCEPT2_LABELS = {
  imported: "From Concept2",
  matched: "In Concept2",
  queued: "Waiting to go to Concept2",
  sent: "Sent to Concept2",
  refused: "Concept2 didn't accept this row",
};

function WorkoutRow({ workout }: { workout: Workout }) {
  const { today, editWorkout, removeWorkout } = useAppData();
  const [editing, setEditing] = useState(false);

  if (editing) {
    return (
      <li className="p-4">
        <WorkoutForm
          workout={workout}
          today={today}
          onCancel={() => setEditing(false)}
          onDelete={() => removeWorkout(workout.id)}
          onSave={async (data) => {
            const saved = await editWorkout(workout.id, data);
            if (saved) setEditing(false);
            return saved;
          }}
        />
      </li>
    );
  }

  return (
    <li
      className="flex gap-3 border-l-4 px-3 py-3 sm:px-4"
      style={{ borderLeftColor: typeColor(workout.workout_type) }}
    >
      <WorkoutIcon type={workout.workout_type} />

      <div className="min-w-0 flex-1 space-y-1">
        <div className="gap-4 sm:flex sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h3 className="leading-tight font-bold break-words capitalize">
              {workout.workout_type}
            </h3>
            <p className="text-sm text-muted">
              {formatDate(workout.workout_date)}
              {workout.concept2_status &&
                ` · ${CONCEPT2_LABELS[workout.concept2_status]}`}
            </p>
          </div>

          {/* Fixed widths line the numbers up down the list. */}
          <p className="flex shrink-0 gap-x-4 font-bold tabular-nums max-sm:mt-1 max-sm:flex-wrap sm:text-right">
            {workout.distance_meters ? (
              <span className="sm:w-24">
                {workout.distance_meters.toLocaleString()} m
              </span>
            ) : null}
            <span className="sm:w-20">{workout.duration_minutes} min</span>
            <span className="sm:w-16">
              {workout.intensity_rpe ? `RPE ${workout.intensity_rpe}` : ""}
            </span>
          </p>
        </div>

        {workout.notes && (
          <p className="text-sm break-words">{workout.notes}</p>
        )}
      </div>

      <EditButton
        label={`Edit ${workout.workout_type}, ${formatDate(workout.workout_date)}`}
        onClick={() => setEditing(true)}
      />
    </li>
  );
}

export default function WorkoutsPage() {
  const { workouts, today, addWorkout, concept2 } = useAppData();

  return (
    <>
      <h1 className="sr-only">Workouts</h1>

      {/* The form comes first on a phone and sits beside the list on a
          computer. */}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-4 lg:order-2">
          <section className="card card-wide space-y-3 p-4">
            <h2 className="font-bold">Log a workout</h2>
            <WorkoutForm
              today={today}
              onSave={addWorkout}
              offerConcept2={
                !!concept2?.sending_allowed && !!concept2.weight_class
              }
            />
          </section>

          {/* Once it's connected, only problems are worth a line here. */}
          {concept2 && (concept2.error || !concept2.connected) && (
            <p
              className={`text-sm ${concept2.error ? "text-danger" : "text-muted"}`}
            >
              {concept2.error
                ? "Concept2 didn't sync. "
                : "Row on a Concept2 erg? Your rows can show up here on their own. "}
              <Link
                href="/settings#connected-apps"
                className="font-semibold underline"
              >
                {concept2.connected ? "Concept2 settings" : "Connect it"}
              </Link>
            </p>
          )}
        </div>

        <section className="min-w-0 space-y-2">
          <h2 className="font-bold">History</h2>

          {workouts.length === 0 ? (
            <p className="text-muted">No workouts logged yet.</p>
          ) : (
            <ul className="card card-wide divide-y divide-line overflow-hidden">
              {workouts.map((workout) => (
                <WorkoutRow key={workout.id} workout={workout} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
