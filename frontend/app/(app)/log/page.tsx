"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAppData } from "@/components/AppData";
import EditButton from "@/components/EditButton";
import EstimateNote from "@/components/EstimateNote";
import Figure from "@/components/Figure";
import WorkoutForm from "@/components/WorkoutForm";
import WorkoutIcon from "@/components/WorkoutIcon";
import { describeSets, groupSets } from "@/lib/lifting";
import { searchWorkouts } from "@/lib/search";
import { effortOf, formatDate } from "@/lib/training";
import { formatDistance, unitFor, workoutSpeed } from "@/lib/units";
import { DISTANCE_TYPES, WORKOUT_TYPES, type Workout } from "@/lib/types";

// Where a workout came from or went to, in as few words as it takes.
function sourcesOf(workout: Workout): string[] {
  const names: string[] = [];
  if (workout.concept2_status) {
    names.push(
      workout.concept2_status === "queued"
        ? "Waiting for Concept2"
        : workout.concept2_status === "refused"
          ? "Not accepted by Concept2"
          : "Concept2"
    );
  }
  if (workout.garmin_status) names.push("Garmin");
  if (workout.strava_status) names.push("Strava");
  return names;
}

// "2:30.0 /500m" as a number and its unit.
function split(text: string) {
  const [value, unit] = text.split(" ");
  return { value, unit };
}

function WorkoutRow({
  workout,
  askFeel,
}: {
  workout: Workout;
  // Whether to ask how it felt.
  askFeel: boolean;
}) {
  const { today, preferences, editWorkout, removeWorkout } = useAppData();
  const speed = workoutSpeed(workout, preferences);
  const effort = effortOf(workout);
  const distance =
    workout.distance_meters &&
    formatDistance(
      workout.distance_meters,
      unitFor(workout.workout_type, preferences)
    );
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
    <li className="space-y-3 p-4">
      <div className="flex items-center gap-3">
        <WorkoutIcon type={workout.workout_type} />
        <div className="min-w-0 flex-1">
          <h3 className="leading-tight font-semibold break-words capitalize">
            {workout.workout_type}
          </h3>
          <p className="text-sm text-muted">
            {[formatDate(workout.workout_date), ...sourcesOf(workout)].join(
              " · "
            )}
          </p>
        </div>
        <EditButton
          label={`Edit ${workout.workout_type}, ${formatDate(workout.workout_date)}`}
          onClick={() => setEditing(true)}
        />
      </div>

      <dl className="flex flex-wrap gap-x-6 gap-y-2">
        {distance && <Figure label="Distance" {...split(distance)} />}
        {speed && <Figure label={speed.label} {...split(speed.value)} />}
        <Figure label="Time" value={String(workout.duration_minutes)} unit="min" />
        {effort && (
          <Figure
            label={workout.intensity_rpe ? "RPE" : "Est. RPE"}
            value={String(effort)}
          />
        )}
      </dl>

      <div className="space-y-2 empty:hidden">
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

        {askFeel && <EstimateNote workout={workout} />}

        {workout.workout_type === "lifting" && workout.sets.length === 0 && (
          <button
            onClick={() => setEditing(true)}
            className="link"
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
    <p
      className={`text-sm max-sm:py-2 ${failing ? "text-danger" : "text-muted"}`}
    >
      {failing
        ? `${failing} didn't sync. `
        : ""}
      <Link href="/settings/connected-apps" className="font-semibold underline">
        {failing ? "Fix it" : "Connect Concept2 or Garmin"}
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
      <h2 className="pt-3 text-lg font-bold sm:pt-0">
        {!searching
          ? "Recent workouts"
          : `${found.length} ${found.length === 1 ? "workout" : "workouts"} found`}
      </h2>

      {workouts.length > RECENT && (
        <div className="flex gap-2">
          <input
            className="field field-plain flex-1"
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
            className="field field-plain max-w-36"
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
            ? "No workouts yet"
            : "Nothing matches"}
        </p>
      ) : (
        <ul className="card card-wide divide-y divide-line overflow-hidden">
          {shown.map((workout) => (
            <WorkoutRow
              key={workout.id}
              workout={workout}
              askFeel={workout.id === workouts[0].id}
            />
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
