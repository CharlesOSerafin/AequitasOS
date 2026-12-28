"use client";

import { useState } from "react";
import Link from "next/link";
import { useAppData } from "@/components/AppData";
import Figure from "@/components/Figure";
import WorkoutForm from "@/components/WorkoutForm";
import WorkoutIcon, { typeColor } from "@/components/WorkoutIcon";
import { formatDate } from "@/lib/training";
import { formatDistance, unitFor, workoutSpeed } from "@/lib/units";
import type { Workout } from "@/lib/types";

const CONCEPT2_LABELS = {
  imported: "From Concept2",
  matched: "In Concept2",
  queued: "Waiting to go to Concept2",
  sent: "Sent to Concept2",
  refused: "Concept2 didn't accept this row",
};

const GARMIN_LABELS = {
  imported: "From Garmin",
  matched: "In Garmin",
};

function WorkoutCard({ workout }: { workout: Workout }) {
  const { today, preferences, editWorkout, removeWorkout } = useAppData();
  const speed = workoutSpeed(workout, preferences);
  const [editing, setEditing] = useState(false);

  if (editing) {
    return (
      <li className="card card-wide p-4 sm:p-5">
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

  return (
    <li
      className="card card-wide overflow-hidden border-l-4"
      style={{ borderLeftColor: typeColor(workout.workout_type) }}
    >
      <div className="space-y-4 p-4 sm:px-5">
        <div className="flex items-center gap-3">
          <WorkoutIcon type={workout.workout_type} />
          <div className="min-w-0">
            <h3 className="text-lg leading-tight font-bold break-words capitalize">
              {workout.workout_type}
            </h3>
            <p className="text-sm text-muted">
              {formatDate(workout.workout_date)}
              {workout.concept2_status &&
                ` · ${CONCEPT2_LABELS[workout.concept2_status]}`}
              {workout.garmin_status &&
                ` · ${GARMIN_LABELS[workout.garmin_status]}`}
            </p>
          </div>
        </div>

        <dl className="flex flex-wrap gap-x-8 gap-y-3">
          {workout.distance_meters ? (
            <Figure
              label="Distance"
              value={formatDistance(
                workout.distance_meters,
                unitFor(workout.workout_type, preferences)
              )}
            />
          ) : null}
          <Figure label="Time" value={`${workout.duration_minutes} min`} />
          {speed && <Figure label={speed.label} value={speed.value} />}
          {workout.intensity_rpe ? (
            <Figure label="RPE" value={String(workout.intensity_rpe)} />
          ) : null}
        </dl>

        {workout.notes && <p className="break-words">{workout.notes}</p>}
      </div>

      <div className="flex gap-1 border-t border-line px-2 py-1">
        <button onClick={() => setEditing(true)} className="button button-quiet">
          Edit
        </button>
        <button
          onClick={() => removeWorkout(workout.id)}
          className="button button-quiet button-danger"
        >
          Delete
        </button>
      </div>
    </li>
  );
}

// Says whether workouts arrive from other apps, and leads to their settings.
function ConnectedAppsNote() {
  const { concept2, garmin } = useAppData();
  if (!concept2 && !garmin) return null;

  const apps = [
    { name: "Concept2", status: concept2 },
    { name: "Garmin", status: garmin },
  ];
  const names = (test: "connected" | "error") =>
    apps
      .filter((app) => app.status?.connected && app.status[test])
      .map((app) => app.name)
      .join(" and ");
  const failing = names("error");
  const connected = names("connected");

  return (
    <p className={failing ? "text-danger" : "text-muted"}>
      {failing
        ? `${failing} didn't sync. `
        : connected
          ? `New ${connected} workouts show up here on their own. `
          : "Your Concept2 and Garmin workouts can show up here on their own. "}
      <Link href="/settings#connected-apps" className="underline">
        {failing || connected ? "Connected apps" : "Connect them in Settings"}
      </Link>
    </p>
  );
}

export default function WorkoutsPage() {
  const { workouts, today, addWorkout, concept2 } = useAppData();

  return (
    <>
      <h1 className="text-2xl font-bold">Workouts</h1>

      <section className="card card-wide space-y-4 p-4 sm:p-6">
        <h2 className="text-lg font-bold">Log a workout</h2>
        <WorkoutForm
          today={today}
          onSave={addWorkout}
          offerConcept2={
            !!concept2?.sending_allowed && !!concept2.weight_class
          }
        />
      </section>

      <ConnectedAppsNote />

      <section className="space-y-4">
        <h2 className="text-lg font-bold">History</h2>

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
