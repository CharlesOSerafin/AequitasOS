"use client";

import { useState } from "react";
import { useAppData } from "@/components/AppData";
import WorkoutForm from "@/components/WorkoutForm";
import { formatDate } from "@/lib/training";
import type { Workout } from "@/lib/types";

function WorkoutCard({ workout }: { workout: Workout }) {
  const { today, editWorkout, removeWorkout } = useAppData();
  const [editing, setEditing] = useState(false);

  if (editing) {
    return (
      <li className="card p-4 sm:p-5">
        <WorkoutForm
          workout={workout}
          today={today}
          onCancel={() => setEditing(false)}
          onSave={async (data) => {
            const saved = await editWorkout(workout.id, data);
            if (saved) setEditing(false);
            return saved;
          }}
        />
      </li>
    );
  }

  const details = [
    `${workout.duration_minutes} min`,
    workout.distance_meters &&
      `${workout.distance_meters.toLocaleString()} m`,
    workout.intensity_rpe && `RPE ${workout.intensity_rpe}`,
  ].filter(Boolean);

  return (
    <li className="card flex flex-wrap items-start justify-between gap-3 p-4 sm:p-5">
      <div className="min-w-0 flex-1 basis-56">
        <h3 className="font-semibold capitalize">{workout.workout_type}</h3>
        <p className="text-sm text-muted">{formatDate(workout.workout_date)}</p>
        <p className="mt-2">{details.join(" · ")}</p>
        {workout.notes && (
          <p className="mt-2 break-words text-muted">{workout.notes}</p>
        )}
      </div>

      <div className="flex gap-2">
        <button onClick={() => setEditing(true)} className="button">
          Edit
        </button>
        <button
          onClick={() => removeWorkout(workout.id)}
          className="button button-danger"
        >
          Delete
        </button>
      </div>
    </li>
  );
}

export default function WorkoutsPage() {
  const { workouts, today, addWorkout } = useAppData();

  return (
    <>
      <h1 className="text-2xl font-bold">Workouts</h1>

      <section className="card space-y-4 p-4 sm:p-6">
        <h2 className="text-lg font-semibold">Log a workout</h2>
        <WorkoutForm today={today} onSave={addWorkout} />
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">History</h2>

        {workouts.length === 0 ? (
          <p className="text-muted">No workouts logged yet.</p>
        ) : (
          <ul className="grid gap-3">
            {workouts.map((workout) => (
              <WorkoutCard key={workout.id} workout={workout} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
