"use client";

import { useState } from "react";
import { useAppData } from "@/components/AppData";
import EditButton from "@/components/EditButton";
import EventForm from "@/components/plan/EventForm";
import TeamSessionForm from "@/components/plan/TeamSessionForm";
import WorkoutIcon from "@/components/WorkoutIcon";
import { plannedName } from "@/lib/today";
import { addDays, effortOf, formatDate } from "@/lib/training";
import { formatDistance, formatTime, unitFor, workoutSpeed } from "@/lib/units";
import type {
  PlanEvent,
  PlanEventInput,
  PlannedWorkout,
  Preferences,
  TeamSession,
  TeamSessionInput,
  Workout,
} from "@/lib/types";

const SPORTS = ["rowing", "running", "biking"];

// The pace, speed or power and the heart rate to aim for. In a session with
// hard parts, that's what they are for.
export function targetsOf(workout: PlannedWorkout, preferences: Preferences) {
  const [slow, fast] = [workout.speed_low, workout.speed_high].map(
    (speed) =>
      speed &&
      workoutSpeed(
        {
          workout_type: workout.workout_type,
          duration_minutes: 1,
          distance_meters: speed,
        },
        preferences
      )
  );
  // Tenths of a second are too fine for a range.
  const [low, high] = [slow, fast].map((s) =>
    s ? s.value.split(" ")[0].replace(/(:\d\d)\.\d$/, "$1") : ""
  );

  return {
    hardParts:
      workout.slot.includes("intervals") ||
      workout.slot.startsWith("race") ||
      workout.slot === "steady_hard",
    speed:
      slow && fast
        ? {
            label: slow.label,
            // A pace counts down as it gets faster.
            value: slow.label === "Pace" ? `${high}–${low}` : `${low}–${high}`,
            unit: slow.value.split(" ")[1],
          }
        : null,
    heartRate:
      workout.heart_rate_low && workout.heart_rate_high
        ? `${workout.heart_rate_low}–${workout.heart_rate_high}`
        : null,
  };
}

// The reason for a workout, for whoever wants it.
export function Why({ workout }: { workout: PlannedWorkout }) {
  return (
    <details className="text-sm text-muted">
      <summary className="-my-2 inline-flex min-h-11 cursor-pointer list-none items-center gap-1 font-semibold text-primary [&::-webkit-details-marker]:hidden">
        Why this?
      </summary>
      <p className="pt-1">
        {workout.why}{" "}
        <a
          href={workout.source}
          target="_blank"
          rel="noreferrer"
          className="underline"
        >
          Source
        </a>
      </p>
    </details>
  );
}

// "Done", with how hard it was when that's known.
function Done({ workoutId }: { workoutId: number | null }) {
  const { workouts } = useAppData();
  const workout = workouts.find((w) => w.id === workoutId);
  if (!workout) return null;
  const effort = effortOf(workout);

  return (
    <p className="text-sm font-semibold text-success">
      Done · {workout.duration_minutes} min
      {effort ? ` · RPE ${effort}` : ""}
    </p>
  );
}

function Row({
  type,
  children,
}: {
  type: string;
  children: React.ReactNode;
}) {
  return (
    <li className="flex gap-3 px-4 py-3">
      <WorkoutIcon type={type} />
      {children}
    </li>
  );
}

// A workout that nothing had planned.
export function LoggedRow({ workout }: { workout: Workout }) {
  const { preferences } = useAppData();

  return (
    <Row type={workout.workout_type}>
      <div className="min-w-0 flex-1 space-y-0.5">
        <h4 className="leading-tight font-semibold break-words capitalize">
          {workout.workout_type}
        </h4>
        <p className="text-sm text-muted">
          {[
            workout.distance_meters &&
              formatDistance(
                workout.distance_meters,
                unitFor(workout.workout_type, preferences)
              ),
            workoutSpeed(workout, preferences)?.value,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <Done workoutId={workout.id} />
      </div>
    </Row>
  );
}

const PRIORITIES = {
  main: "main event",
  secondary: "smaller event",
  fun: "for fun",
};

export function EventRow({
  event,
  onSave,
  onDelete,
}: {
  event: PlanEvent;
  onSave: (data: PlanEventInput) => Promise<boolean>;
  onDelete: () => void;
}) {
  const { preferences } = useAppData();
  const [editing, setEditing] = useState(false);

  if (editing) {
    return (
      <li className="p-4">
        <EventForm
          event={event}
          day={event.event_date}
          onSave={async (data) => {
            const saved = await onSave(data);
            if (saved) setEditing(false);
            return saved;
          }}
          onCancel={() => setEditing(false)}
          onDelete={onDelete}
        />
      </li>
    );
  }

  return (
    <Row type={event.sport}>
      <div className="min-w-0 flex-1 space-y-0.5">
        <h4 className="leading-tight font-semibold break-words">{event.title}</h4>
        <p className="text-sm text-muted">
          {[
            `${event.sport}, ${PRIORITIES[event.priority]}`,
            event.distance_meters &&
              formatDistance(
                event.distance_meters,
                unitFor(event.sport, preferences)
              ),
            event.target_minutes && `goal ${formatTime(event.target_minutes)}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {event.predicted_minutes && !event.workout_id && (
          <p className="text-sm">
            Predicted {formatTime(event.predicted_minutes)}
          </p>
        )}
        <Done workoutId={event.workout_id} />
      </div>
      <EditButton
        label={`Edit ${event.title}`}
        onClick={() => setEditing(true)}
      />
    </Row>
  );
}

export function TeamRow({
  session,
  onSave,
  onDelete,
}: {
  session: TeamSession;
  onSave: (data: TeamSessionInput) => Promise<boolean>;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const off = session.workout_type === "off";
  const whose = session.is_own ? "Your" : "Team";
  const name = `${whose} ${off ? "day off" : session.workout_type}`;

  if (editing) {
    return (
      <li className="p-4">
        <TeamSessionForm
          session={session}
          day={session.session_date}
          onSave={async (data) => {
            const saved = await onSave(data);
            if (saved) setEditing(false);
            return saved;
          }}
          onCancel={() => setEditing(false)}
          onDelete={onDelete}
        />
      </li>
    );
  }

  return (
    <Row type={off ? "recovery" : session.workout_type}>
      <div className="min-w-0 flex-1 space-y-0.5">
        <h4 className="leading-tight font-semibold break-words">
          {session.title || name}
        </h4>
        <p className="text-sm text-muted">
          {[
            session.title && name,
            !off &&
              (session.minutes
                ? `${session.minutes} min`
                : "length not known"),
            session.rpe && `RPE ${session.rpe}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <Done workoutId={session.workout_id} />
      </div>
      <EditButton
        label={`Edit ${name}, ${formatDate(session.session_date)}`}
        onClick={() => setEditing(true)}
      />
    </Row>
  );
}

type PlannedActions = {
  workout: PlannedWorkout;
  week: string;
  onChange: (data: {
    planned_date?: string;
    workout_type?: string;
  }) => Promise<boolean>;
  onDrop: () => void;
};

// Moves a planned workout, swaps its sport or takes it out.
export function PlannedEditor({
  workout,
  week,
  onChange,
  onDrop,
}: PlannedActions) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className="field-label">
        <span>Day</span>
        <select
          className="field"
          value={workout.planned_date}
          onChange={(e) => onChange({ planned_date: e.target.value })}
        >
          {[0, 1, 2, 3, 4, 5, 6].map((n) => {
            const day = addDays(week, n);
            return (
              <option key={day} value={day}>
                {formatDate(day)}
              </option>
            );
          })}
        </select>
      </label>
      {workout.workout_type !== "lifting" && (
        <label className="field-label">
          <span>Sport</span>
          <select
            className="field capitalize"
            value={workout.workout_type}
            onChange={(e) => onChange({ workout_type: e.target.value })}
          >
            {SPORTS.map((sport) => (
              <option key={sport}>{sport}</option>
            ))}
          </select>
        </label>
      )}
      <button
        onClick={onDrop}
        className="button button-quiet button-danger"
      >
        Drop it
      </button>
    </div>
  );
}

export function PlannedRow({
  workout,
  week,
  onChange,
  onDrop,
}: PlannedActions) {
  const { preferences } = useAppData();
  const [editing, setEditing] = useState(false);
  const { hardParts, speed, heartRate } = targetsOf(workout, preferences);

  return (
    <Row type={workout.workout_type}>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h4 className="leading-tight font-semibold break-words">
              {plannedName(workout)}
            </h4>
            <p className="text-sm text-muted tabular-nums">
              {[
                workout.distance_meters &&
                  formatDistance(
                    workout.distance_meters,
                    unitFor(workout.workout_type, preferences)
                  ),
                `${workout.minutes} min`,
                `RPE ${workout.rpe}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <EditButton
            label={`Change ${workout.title}, ${formatDate(workout.planned_date)}`}
            onClick={() => setEditing(!editing)}
          />
        </div>

        <Done workoutId={workout.workout_id} />
        {!workout.workout_id && (
          <>
            {(speed || heartRate) && (
              <p className="text-sm font-semibold tabular-nums">
                {hardParts && "Hard parts "}
                {[
                  speed && `${speed.value} ${speed.unit}`,
                  heartRate && `${heartRate} bpm`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
            <p className="text-sm">{workout.detail}</p>
            <Why workout={workout} />
          </>
        )}

        {editing && (
          <PlannedEditor
            workout={workout}
            week={week}
            onChange={onChange}
            onDrop={onDrop}
          />
        )}
      </div>
    </Row>
  );
}
