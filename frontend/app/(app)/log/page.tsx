"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAppData } from "@/components/AppData";
import EditButton from "@/components/EditButton";
import EstimateNote from "@/components/EstimateNote";
import WorkoutForm from "@/components/WorkoutForm";
import WorkoutIcon, { typeColor } from "@/components/WorkoutIcon";
import { describeSets, groupSets } from "@/lib/lifting";
import { searchWorkouts } from "@/lib/search";
import { formatDate } from "@/lib/training";
import { formatDistance, unitFor, workoutSpeed } from "@/lib/units";
import { DISTANCE_TYPES, WORKOUT_TYPES, type Workout } from "@/lib/types";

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

const STRAVA_LABELS = {
  imported: "From Strava",
  matched: "In Strava",
};

function WorkoutRow({ workout }: { workout: Workout }) {
  const { today, preferences, editWorkout, removeWorkout } = useAppData();
  const speed = workoutSpeed(workout, preferences);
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
        {/* The numbers go under the name, or beside it when there's room. */}
        <div className="flex flex-wrap items-center gap-x-4 @2xl:flex-nowrap">
          <div className="min-w-0 flex-1">
            <h3 className="leading-tight font-bold break-words capitalize">
              {workout.workout_type}
            </h3>
            <p className="text-sm text-muted">
              {formatDate(workout.workout_date)}
              {workout.concept2_status &&
                ` · ${CONCEPT2_LABELS[workout.concept2_status]}`}
              {workout.garmin_status &&
                ` · ${GARMIN_LABELS[workout.garmin_status]}`}
              {workout.strava_status &&
                ` · ${STRAVA_LABELS[workout.strava_status]}`}
            </p>
          </div>

          {/* Fixed widths line the numbers up down the list. */}
          <p className="order-2 flex w-full shrink-0 flex-wrap items-baseline gap-x-3 font-bold tabular-nums @2xl:order-none @2xl:w-auto @2xl:text-right">
            {workout.distance_meters ? (
              <span className="@2xl:w-24">
                {formatDistance(
                  workout.distance_meters,
                  unitFor(workout.workout_type, preferences)
                )}
              </span>
            ) : null}
            <span className="@2xl:w-16">{workout.duration_minutes} min</span>
            <span className="text-sm font-semibold empty:hidden @2xl:w-24 @2xl:empty:inline">
              {speed && <span title={speed.label}>{speed.value}</span>}
            </span>
            <span className="text-sm font-semibold empty:hidden @2xl:w-24 @2xl:empty:inline">
              {workout.intensity_rpe
                ? `RPE ${workout.intensity_rpe}`
                : workout.estimated_rpe
                  ? `Est. RPE ${workout.estimated_rpe}`
                  : ""}
            </span>
          </p>

          <EditButton
            label={`Edit ${workout.workout_type}, ${formatDate(workout.workout_date)}`}
            onClick={() => setEditing(true)}
          />
        </div>

        {workout.sets.length > 0 && (
          <ul className="text-sm">
            {groupSets(workout.sets).map(({ exercise, sets }, index) => (
              <li key={index} className="break-words">
                <span className="font-semibold">{exercise}</span>{" "}
                {describeSets(sets, preferences.weight_unit)}
              </li>
            ))}
          </ul>
        )}

        <EstimateNote workout={workout} />

        {workout.workout_type === "lifting" && workout.sets.length === 0 && (
          <button
            onClick={() => setEditing(true)}
            className="-my-2 min-h-11 cursor-pointer text-sm font-semibold text-primary"
          >
            Add sets
          </button>
        )}

        {DISTANCE_TYPES.includes(workout.workout_type) &&
          !workout.distance_meters && (
            <p className="text-sm">
              Distance missing.{" "}
              <button
                onClick={() => setEditing(true)}
                className="-my-2 min-h-11 cursor-pointer font-semibold text-primary"
              >
                Add distance
              </button>
            </p>
          )}

        {workout.notes && (
          <p className="text-sm break-words">{workout.notes}</p>
        )}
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

  // Once an app is connected, only problems are worth a line here.
  if (!failing && names("connected")) return null;

  return (
    <p className={`text-sm ${failing ? "text-danger" : "text-muted"}`}>
      {failing
        ? `${failing} didn't sync. `
        : "Your Concept2 and Garmin workouts can show up here on their own. "}
      <Link href="/settings/connected-apps" className="font-semibold underline">
        {failing ? "Connected apps" : "Connect them"}
      </Link>
    </p>
  );
}

// How much of the history shows at first, and how much each tap adds.
const RECENT = 8;
const MORE = 25;

const capitalize = (text: string) => text[0].toUpperCase() + text.slice(1);

function History() {
  const { workouts, preferences } = useAppData();
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [limit, setLimit] = useState(RECENT);

  const searching = query.trim() !== "" || type !== "";
  const found = searchWorkouts(workouts, query, type, preferences);
  const shown = found.slice(0, limit);
  const types = [...new Set(workouts.map((w) => w.workout_type))].sort();

  return (
    <section className="min-w-0 space-y-2">
      <h2 className="font-bold">
        {!searching
          ? "Recent workouts"
          : `${found.length} ${found.length === 1 ? "workout" : "workouts"} found`}
      </h2>

      {workouts.length > RECENT && (
        <div className="flex gap-2">
          <input
            className="field flex-1"
            type="search"
            aria-label="Search workouts"
            placeholder="2k, back squat, June"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(RECENT);
            }}
          />
          <select
            className="field max-w-36"
            aria-label="Type"
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              setLimit(RECENT);
            }}
          >
            <option value="">All types</option>
            {types.map((name) => (
              <option key={name} value={name}>
                {capitalize(name)}
              </option>
            ))}
          </select>
        </div>
      )}

      {shown.length === 0 ? (
        <p className="text-muted">
          {workouts.length === 0
            ? "No workouts logged yet."
            : "Nothing matches. Try a distance, an exercise, a month or a word from your notes."}
        </p>
      ) : (
        <ul className="@container card card-wide divide-y divide-line overflow-hidden">
          {shown.map((workout) => (
            <WorkoutRow key={workout.id} workout={workout} />
          ))}
        </ul>
      )}
      {found.length > limit && (
        <button onClick={() => setLimit(limit + MORE)} className="button w-full">
          Show {Math.min(MORE, found.length - limit)} more of {found.length}
        </button>
      )}
    </section>
  );
}

function LogPage() {
  const router = useRouter();
  const params = useSearchParams();
  const { user, today, addWorkout, concept2 } = useAppData();

  // Today's suggestion, when the user came here to log it.
  const type = params.get("type");
  const start =
    type && WORKOUT_TYPES.includes(type)
      ? {
          type,
          minutes: Number(params.get("minutes")) || null,
          meters: Number(params.get("meters")) || null,
        }
      : undefined;

  return (
    <>
      <h1 className="sr-only">Log</h1>

      {/* The form comes first on a phone and sits beside the list on a
          computer. */}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-4 lg:order-2">
          <section className="card card-wide space-y-3 p-4">
            <h2 className="font-bold">Log a workout</h2>
            <WorkoutForm
              // Start over once the user is known, to pick up their draft.
              key={`${user?.email} ${params}`}
              today={today}
              start={start}
              onSave={async (data) => {
                const saved = await addWorkout(data);
                // So that a reload doesn't fill the suggestion in again.
                if (saved && start) router.replace("/log");
                return saved;
              }}
              offerConcept2={
                !!concept2?.sending_allowed && !!concept2.weight_class
              }
            />
          </section>

          <ConnectedAppsNote />
        </div>

        <History />
      </div>
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <LogPage />
    </Suspense>
  );
}
