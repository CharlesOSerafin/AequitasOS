"use client";

import { useState } from "react";
import { CheckCircle } from "@phosphor-icons/react";
import Link from "next/link";
import { useAppData } from "@/components/AppData";
import Figure from "@/components/Figure";
import { KINDS } from "@/components/plan/MonthGrid";
import DailyCheck, { Pauses } from "@/components/plan/DailyCheck";
import LiftSteps from "@/components/plan/LiftSteps";
import PlannedChanges, { AdjustOffer } from "@/components/plan/PlannedChanges";
import { targetsOf, Why } from "@/components/plan/PlanRows";
import { usePlans, type Plans } from "@/components/plan/usePlans";
import Review from "@/components/plan/Review";
import WeekStrip from "@/components/plan/WeekStrip";
import WorkoutIcon from "@/components/WorkoutIcon";
import { WorkoutFigures, WorkoutSets } from "@/components/WorkoutNumbers";
import { planWeek } from "@/lib/api";
import {
  doneName,
  formatClock,
  formatHours,
  kindOfDay,
  plannedInstead,
  plannedName,
  sessionsFor,
  splitDay,
  timingOf,
  weekProgress,
  type DoneWorkout,
  type Session,
} from "@/lib/today";
import { addDays, formatDate, mondayOf } from "@/lib/training";
import { formatDistance, formatDuration, unitFor } from "@/lib/units";
import type { PlannedWorkout, PlanWeek } from "@/lib/types";

function SessionList({ sessions }: { sessions: Session[] }) {
  return (
    <ul className="space-y-3">
      {sessions.map((session) => (
        <li key={session.key} className="flex items-center gap-3">
          <WorkoutIcon type={session.type} />
          <div className="min-w-0 flex-1">
            <p className="leading-tight font-semibold break-words">
              {session.name}
            </p>
            <p className="text-sm text-muted empty:hidden">{session.detail}</p>
          </div>
          {session.done && (
            <CheckCircle
              size={24}
              weight="fill"
              className="shrink-0 text-good"
              aria-label="Done"
            />
          )}
        </li>
      ))}
    </ul>
  );
}

// One workout with everything needed to go and do it.
function Suggestion({
  workout,
  plan,
  plans,
}: {
  workout: PlannedWorkout;
  plan: PlanWeek;
  plans: Plans;
}) {
  const { preferences } = useAppData();
  const { hardParts, speed, heartRate, strokeRate } = targetsOf(
    workout,
    preferences
  );
  const log = new URLSearchParams({
    type: workout.workout_type,
    minutes: String(workout.minutes),
  });
  if (workout.distance_meters) {
    log.set("meters", String(workout.distance_meters));
  }
  if (workout.sets.length > 0) {
    log.set("sets", JSON.stringify(workout.sets));
  }

  return (
    <>
      <h2 className="text-2xl font-bold">{plannedName(workout)}</h2>
      <dl className="grid grid-cols-3 gap-x-4 gap-y-3 sm:max-w-md">
        {workout.distance_meters && (
          <Figure
            label="Distance"
            value={formatDistance(
              workout.distance_meters,
              unitFor(workout.workout_type, preferences)
            )}
          />
        )}
        <Figure label="Time" value={formatDuration(workout.minutes)} />
        <Figure label="RPE" value={String(workout.rpe)} />
        {speed && (
          <div className="col-span-2">
            <Figure
              label={`${hardParts ? "Hard parts, " : ""}${speed.label.toLowerCase()}`.replace(
                /^./,
                (first) => first.toUpperCase()
              )}
              value={speed.value}
              unit={speed.unit}
            />
          </div>
        )}
        {strokeRate && (
          <Figure label="Stroke rate" value={strokeRate} unit="spm" />
        )}
        {heartRate && <Figure label="Heart rate" value={heartRate} />}
      </dl>
      <WorkoutSets workout={workout} />
      <p className="text-sm empty:hidden">{workout.detail}</p>
      <p className="text-sm text-muted empty:hidden">
        {timingOf(workout, plan)}
      </p>
      <Why workout={workout} />
      <Link
        href={`/log?${log}`}
        className="button button-primary w-full sm:max-w-md"
      >
        Log it
      </Link>
      <PlannedChanges workout={workout} week={plan.week_start} plans={plans} />
    </>
  );
}

// What was really done, with the plan as a small line if that was different.
function Finished({ done, day }: { done: DoneWorkout; day: string }) {
  const { preferences } = useAppData();
  const { workout } = done;
  const planned = plannedInstead(done, preferences);

  return (
    <li className="space-y-3 border-line not-first:border-t not-first:pt-4">
      <div className="flex items-center gap-2">
        <h2 className="min-w-0 text-2xl font-bold break-words">
          {doneName(done, preferences)}
        </h2>
        <CheckCircle
          size={24}
          weight="fill"
          className="shrink-0 text-good"
          aria-label="Done"
        />
        {/* A planned workout can be done on another day of its week. */}
        {workout.workout_date !== day && (
          <span className="ml-auto shrink-0 text-sm text-muted">
            {formatDate(workout.workout_date)}
          </span>
        )}
      </div>
      <WorkoutFigures
        workout={workout}
        named={!done.session?.key.startsWith("event ")}
      />
      <WorkoutSets workout={workout} />
      {planned && <p className="text-sm text-muted">Planned: {planned}</p>}
    </li>
  );
}

function Message({
  title,
  text,
  children,
}: {
  title: string;
  text?: string;
  children?: React.ReactNode;
}) {
  return (
    <>
      <h2 className="text-2xl font-bold">{title}</h2>
      {text && <p className="text-sm text-muted">{text}</p>}
      {children}
    </>
  );
}

function TodayCard({ plan, plans }: { plan: PlanWeek; plans: Plans }) {
  const { run } = plans;
  const { user, workouts, today, preferences } = useAppData();
  const [planning, setPlanning] = useState(false);

  const sessions = sessionsFor(plan, today, preferences);
  const kind = kindOfDay(sessions);
  const { done, left } = splitDay(sessions, workouts, today);
  // The biggest one that's still to do. The others are listed below it.
  const workout = plan.workouts
    .filter((w) => left.some((s) => !s.done && s.key === `planned ${w.id}`))
    .sort((a, b) => b.minutes * b.rpe - a.minutes * a.rpe)[0];
  const others = left.filter((s) => s.key !== `planned ${workout?.id}`);

  function content() {
    if (workout) {
      return (
        <Suggestion
          key={workout.id}
          workout={workout}
          plan={plan}
          plans={plans}
        />
      );
    }
    if (sessions.length > 0) {
      if (left.every((s) => s.done)) {
        // What was done says it all.
        return done.length > 0 ? null : <Message title="Done for today" />;
      }
      return (
        <Message
          title={
            plan.events.some((e) => e.event_date === today)
              ? "Event day"
              : kind
          }
        >
          <Link href="/log" className="button button-primary">
            Log it
          </Link>
        </Message>
      );
    }
    return setup() ?? restDay();
  }

  // What's missing before there are suggestions, if anything.
  function setup() {
    if (!user?.weekly_hours || !user.plan_start) {
      return (
        <Message
          title="Get daily workouts"
          text="Tell Argo your usual hours and free days, and it suggests a workout for each day around your practices."
        >
          <Link href="/plan" className="button button-primary">
            Set up your week
          </Link>
        </Message>
      );
    }
    if (!plan.kind) {
      return (
        <Message
          title={`Your plan starts ${formatDate(user.plan_start)}`}
        >
          <Link href="/log" className="button button-primary">
            Log a workout
          </Link>
        </Message>
      );
    }
    if (!plan.planned) {
      return (
        <Message
          title="Week not planned"
          text={plan.question ? "There's one question to answer first." : undefined}
        >
          {plan.question ? (
            <Link href={`/plan?day=${today}`} className="button button-primary">
              Answer and plan
            </Link>
          ) : (
            <button
              disabled={planning}
              onClick={async () => {
                setPlanning(true);
                await run(() =>
                  planWeek(plan.week_start, { today, focus: null, answer: false })
                );
                setPlanning(false);
              }}
              className="button button-primary"
            >
              {planning ? "Planning…" : "Plan this week"}
            </button>
          )}
        </Message>
      );
    }
    return null;
  }

  function restDay() {
    if (done.length > 0) return null;
    // A suggestion the user turned into rest.
    const rest = plan.workouts.find(
      (w) => w.planned_date === today && w.workout_type === "off"
    );
    return (
      <Message title="Rest day">
        {rest && (
          <PlannedChanges
            key={rest.id}
            workout={rest}
            week={plan.week_start}
            plans={plans}
          />
        )}
      </Message>
    );
  }

  const main = content();
  // Below today's practices too, or it would only show on a day without any.
  const missing = sessions.length > 0 && !workout ? setup() : null;

  return (
    <section
      aria-label="Today"
      className="card card-wide space-y-4 p-4 sm:p-6"
    >
      {workout && (
        <p className="text-sm font-semibold text-muted">
          {workout.slot === "own"
            ? "Your own"
            : workout.changed
              ? "Changed by you"
              : "Suggested"}{" "}
          <span aria-hidden="true">·</span> {kind}
          {workout.start_time && ` · ${formatClock(workout.start_time)}`}
        </p>
      )}
      <DailyCheck plan={plan} workout={workout} plans={plans} />
      {main}
      {plans.offer === plan.week_start && !plan.comeback && (
        <div className="border-t border-line pt-4">
          <AdjustOffer week={plan.week_start} plans={plans} />
        </div>
      )}
      {others.length > 0 && (
        <div className="space-y-3 border-t border-line pt-4">
          {workout && <h3 className="text-sm font-semibold text-muted">Also today</h3>}
          <SessionList sessions={others} />
        </div>
      )}
      {done.length > 0 && (
        <ul
          className={`space-y-4 ${main ? "border-t border-line pt-4" : ""}`}
        >
          {done.map((d) => (
            <Finished key={d.workout.id} done={d} day={today} />
          ))}
        </ul>
      )}
      {missing && (
        <div className="space-y-4 border-t border-line pt-4">{missing}</div>
      )}
    </section>
  );
}

function WeekCard({ plan }: { plan: PlanWeek }) {
  const { workouts, today } = useAppData();
  const { doneMinutes, totalMinutes, counts } = weekProgress(plan, workouts);
  const percent = totalMinutes
    ? Math.min((doneMinutes / totalMinutes) * 100, 100)
    : 0;

  return (
    <section className="card card-wide space-y-3 p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-semibold">This week</h2>
        {plan.kind && (
          <span className="text-sm text-muted">{KINDS[plan.kind]}</span>
        )}
      </div>
      <p className="flex items-baseline gap-2 tabular-nums">
        <span className="text-3xl font-semibold">
          {formatHours(doneMinutes)}
        </span>
        {totalMinutes && (
          <span className="text-muted">of {formatHours(totalMinutes)}</span>
        )}
      </p>
      {totalMinutes && (
        <div
          role="progressbar"
          aria-label="Training time this week"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(percent)}
          className="h-1.5 overflow-hidden rounded-full bg-track"
        >
          <div
            className="h-full rounded-full bg-good"
            style={{ width: `${percent}%` }}
          />
        </div>
      )}
      {counts.length > 0 && (
        <dl className="flex flex-wrap gap-x-7 gap-y-2">
          {counts.map(({ type, done, total }) => (
            <Figure
              key={type}
              label={type[0].toUpperCase() + type.slice(1)}
              value={`${done}/${total}`}
            />
          ))}
        </dl>
      )}
      {plan.out_of_date && (
        <p className="flex items-center justify-between gap-3 text-sm">
          Your practices changed.
          <Link href={`/plan?day=${today}`} className="link">
            Plan again
          </Link>
        </p>
      )}
    </section>
  );
}

function TomorrowCard({ plan, day }: { plan: PlanWeek; day: string }) {
  const { preferences } = useAppData();
  const sessions = sessionsFor(plan, day, preferences);
  const newWeek = plan.kind && !plan.planned && day === plan.week_start;

  return (
    <section className="card card-wide space-y-3 p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">Tomorrow</h2>
        <Link href={`/plan?day=${day}`} className="link">
          {newWeek ? "Plan next week" : "See plan"}
        </Link>
      </div>
      {sessions.length > 0 ? (
        <SessionList sessions={sessions} />
      ) : (
        <p className="text-sm text-muted">
          {plan.planned ? "Rest day" : "Nothing planned"}
        </p>
      )}
    </section>
  );
}

export default function TodayPage() {
  const { today } = useAppData();
  const week = today && mondayOf(today);
  // Two weeks, because tomorrow can be in the next one.
  const plans = usePlans(week, 2);
  const { weeks, error } = plans;
  const plan = weeks.find((w) => w.week_start === week);

  if (!today) return null;

  const tomorrow = addDays(today, 1);
  const tomorrowsPlan = weeks.find((w) => w.week_start === mondayOf(tomorrow));

  return (
    <>
      <h1 className="sr-only">Today, {formatDate(today)}</h1>

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-danger-surface p-4 text-danger"
        >
          {error}
        </p>
      )}

      {!plan ? (
        !error && <p className="text-muted">Loading…</p>
      ) : (
        <>
          <WeekStrip plan={plan} />
          <Pauses plan={plan} plans={plans} />
          <Review plan={plan} plans={plans} />
          <div className="grid items-start gap-2 sm:gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <TodayCard plan={plan} plans={plans} />
            <div className="min-w-0 space-y-2 sm:space-y-4">
              <LiftSteps plan={plan} plans={plans} />
              <WeekCard plan={plan} />
              {tomorrowsPlan && (
                <TomorrowCard plan={tomorrowsPlan} day={tomorrow} />
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}
