"use client";

import { useState } from "react";
import { useAppData } from "@/components/AppData";
import EditButton from "@/components/EditButton";
import EventForm from "@/components/plan/EventForm";
import TeamSessionForm from "@/components/plan/TeamSessionForm";
import PlannedChanges from "@/components/plan/PlannedChanges";
import type { Plans } from "@/components/plan/usePlans";
import WorkoutIcon from "@/components/WorkoutIcon";
import { WorkoutSets } from "@/components/WorkoutNumbers";
import {
  doneName,
  formatClock,
  plannedInstead,
  plannedName,
  practiceSession,
  suggestedSession,
  timingOf,
  type Session,
} from "@/lib/today";
import { effortOf, formatDate } from "@/lib/training";
import {
  formatDistance,
  formatDuration,
  formatTime,
  unitFor,
  workoutSpeed,
} from "@/lib/units";
import type {
  PlanEvent,
  PlanEventInput,
  PlannedWorkout,
  PlanWeek,
  Preferences,
  TeamSession,
  TeamSessionInput,
  Workout,
} from "@/lib/types";

// The pace, speed or power, heart rate and stroke rate to aim for. In a session with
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
      workout.slot.includes("steady"),
    speed:
      slow && fast
        ? {
            label: slow.label,
            // A pace counts down as it gets faster.
            value:
              slow.value === fast.value
                ? slow.value.split(" ")[0]
                : slow.label === "Pace"
                  ? `${high}–${low}`
                  : `${low}–${high}`,
            unit: slow.value.split(" ")[1],
          }
        : null,
    heartRate:
      workout.heart_rate_low && workout.heart_rate_high
        ? `${workout.heart_rate_low}–${workout.heart_rate_high}`
        : null,
    strokeRate: workout.stroke_rate_low
      ? [...new Set([workout.stroke_rate_low, workout.stroke_rate_high])].join("–")
      : null,
  };
}

// The reason for a workout, for whoever wants it.
export function Why({ workout }: { workout: PlannedWorkout }) {
  if (!workout.why) return null;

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

// What was really done, under the name of that, with the plan as a small line.
function Done({ session }: { session: Session }) {
  const { workouts, preferences } = useAppData();
  const workout = workouts.find((w) => w.id === session.workoutId);
  if (!workout) return null;
  const done = { workout, session };
  const planned = plannedInstead(done, preferences);

  return (
    <>
      <h4 className="leading-tight font-semibold break-words">
        {doneName(done, preferences)}
      </h4>
      <DoneLine workout={workout} />
      {planned && <p className="text-sm text-muted">Planned: {planned}</p>}
    </>
  );
}

// "Done", with the pace, the time and how hard it was, if those are known.
function DoneLine({ workout }: { workout: Workout }) {
  const { preferences } = useAppData();
  const effort = effortOf(workout);

  return (
    <p className="text-sm font-semibold text-success tabular-nums">
      {[
        "Done",
        workoutSpeed(workout, preferences)?.value,
        formatDuration(workout.duration_minutes),
        effort && `RPE ${effort}`,
      ]
        .filter(Boolean)
        .join(" · ")}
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
        <h4 className="leading-tight font-semibold break-words">
          {doneName({ workout, session: null }, preferences)}
        </h4>
        <DoneLine workout={workout} />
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
  const { preferences, workouts } = useAppData();
  const [editing, setEditing] = useState(false);
  const raced = workouts.find((w) => w.id === event.workout_id);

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
        {raced && <DoneLine workout={raced} />}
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
  const { workouts } = useAppData();
  const isDone = workouts.some((w) => w.id === session.workout_id);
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
        {isDone ? (
          <Done session={practiceSession(session)} />
        ) : (
          <>
            <h4 className="leading-tight font-semibold break-words">
              {session.title || name}
            </h4>
            <p className="text-sm text-muted">
              {[
                session.start_time && formatClock(session.start_time),
                session.title && name,
                !off &&
                  (session.minutes
                    ? formatDuration(session.minutes)
                    : "length not known"),
                session.rpe && `RPE ${session.rpe}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </>
        )}
      </div>
      <EditButton
        label={`Edit ${name}, ${formatDate(session.session_date)}`}
        onClick={() => setEditing(true)}
      />
    </Row>
  );
}

export function PlannedRow({
  workout,
  plan,
  plans,
}: {
  workout: PlannedWorkout;
  plan: PlanWeek;
  plans: Plans;
}) {
  const { preferences, workouts } = useAppData();
  const [editing, setEditing] = useState(false);
  const isDone = workouts.some((w) => w.id === workout.workout_id);
  const { hardParts, speed, heartRate, strokeRate } = targetsOf(workout, preferences);
  const resting = workout.workout_type === "off";

  return (
    <Row type={resting ? "recovery" : workout.workout_type}>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            {isDone ? (
              <Done session={suggestedSession(workout)} />
            ) : (
              <>
                <h4 className="leading-tight font-semibold break-words">
                  {plannedName(workout)}
                </h4>
                <p className="text-sm text-muted tabular-nums empty:hidden">
                  {!resting && [
                    workout.start_time && formatClock(workout.start_time),
                    workout.distance_meters &&
                      formatDistance(
                        workout.distance_meters,
                        unitFor(workout.workout_type, preferences)
                      ),
                    formatDuration(workout.minutes),
                    `RPE ${workout.rpe}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </>
            )}
          </div>
          <EditButton
            label={`Change ${workout.title}, ${formatDate(workout.planned_date)}`}
            onClick={() => setEditing(!editing)}
          />
        </div>

        {workout.paused && <p className="text-sm font-semibold">Paused</p>}
        {!workout.workout_id && !workout.paused && (
          <>
            {(speed || heartRate || strokeRate) && (
              <p className="text-sm font-semibold tabular-nums">
                {hardParts && "Hard parts "}
                {[
                  speed && `${speed.value} ${speed.unit}`,
                  strokeRate && `${strokeRate} spm`,
                  heartRate && `${heartRate} bpm`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
            <p className="text-sm empty:hidden">{workout.detail}</p>
            <p className="text-sm text-muted empty:hidden">
              {timingOf(workout, plan)}
            </p>
            <WorkoutSets workout={workout} />
            <Why workout={workout} />
          </>
        )}

        {editing && (
          <div className="pt-1">
            <PlannedChanges workout={workout} week={plan.week_start} plans={plans} />
          </div>
        )}
      </div>
    </Row>
  );
}
