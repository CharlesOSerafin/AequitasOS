"use client";

import { useState } from "react";
import Link from "next/link";
import { useAppData } from "@/components/AppData";
import Figure from "@/components/Figure";
import { KINDS } from "@/components/plan/MonthGrid";
import { PlannedEditor, targetText } from "@/components/plan/PlanRows";
import { usePlans } from "@/components/plan/usePlans";
import WeekStrip from "@/components/plan/WeekStrip";
import { typeColor } from "@/components/WorkoutIcon";
import { dropPlanned, planWeek, updatePlanned } from "@/lib/api";
import {
  formatHours,
  kindOfDay,
  plannedName,
  sessionsFor,
  weekProgress,
  type Session,
} from "@/lib/today";
import { addDays, formatDate, mondayOf, summarizeLoad } from "@/lib/training";
import { formatDistance, unitFor } from "@/lib/units";
import type { PlannedWorkout, PlanWeek } from "@/lib/types";

const WHITE_BUTTON = "button border-white bg-white text-[#0e3a5a]";
const CLEAR_BUTTON = "button border-white/50 bg-transparent text-white";

type Run = (action: () => Promise<unknown>) => Promise<boolean>;

function SessionList({ sessions }: { sessions: Session[] }) {
  return (
    <ul className="space-y-1.5">
      {sessions.map((session) => (
        <li key={session.key} className="flex items-baseline gap-2.5">
          <span
            className="size-2.5 shrink-0 rounded-full"
            style={{ background: typeColor(session.type) }}
          />
          <span className="min-w-0 flex-1 font-semibold break-words">
            {session.name}
          </span>
          <span className="shrink-0 text-sm text-muted tabular-nums">
            {session.done ? (
              <span className="font-semibold text-success">Done</span>
            ) : (
              session.detail
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

// One workout with everything needed to go and do it.
function Suggestion({
  workout,
  kind,
  week,
  run,
}: {
  workout: PlannedWorkout;
  kind: string;
  week: string;
  run: Run;
}) {
  const { preferences } = useAppData();
  const [changing, setChanging] = useState(false);
  const target = targetText(workout, preferences);
  const log = new URLSearchParams({
    type: workout.workout_type,
    minutes: String(workout.minutes),
  });
  if (workout.distance_meters) {
    log.set("meters", String(workout.distance_meters));
  }

  return (
    <>
      <div>
        <p className="text-sm text-white/80">Suggested: {kind}</p>
        <h2 className="text-2xl font-bold">{plannedName(workout)}</h2>
      </div>
      <dl className="flex flex-wrap gap-x-8 gap-y-2">
        {workout.distance_meters && (
          <Figure
            label="Distance"
            value={formatDistance(
              workout.distance_meters,
              unitFor(workout.workout_type, preferences)
            )}
          />
        )}
        <Figure
          label="Time"
          value={`${workout.distance_meters ? "about " : ""}${workout.minutes} min`}
        />
        <Figure label="Effort" value={`RPE ${workout.rpe}`} />
      </dl>
      {target && (
        <p className="tabular-nums">
          <span className="font-semibold">{target[0]}</span>
          {target[1]}
        </p>
      )}
      <p>{workout.detail}</p>
      <p className="text-sm text-white/80">Why: {workout.why}</p>
      <div className="flex gap-3">
        <Link href={`/log?${log}`} className={`${WHITE_BUTTON} flex-1`}>
          Log it
        </Link>
        <button
          onClick={() => setChanging(!changing)}
          aria-expanded={changing}
          className={`${CLEAR_BUTTON} flex-1`}
        >
          Change it
        </button>
      </div>
      {changing && (
        <div className="card p-3 text-foreground">
          <PlannedEditor
            workout={workout}
            week={week}
            onChange={(data) => run(() => updatePlanned(workout.id, data))}
            onDrop={() => run(() => dropPlanned(workout.id))}
          />
        </div>
      )}
    </>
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
      {text && <p>{text}</p>}
      {children}
    </>
  );
}

function TodayCard({ plan, run }: { plan: PlanWeek; run: Run }) {
  const { user, workouts, today, preferences } = useAppData();
  const [planning, setPlanning] = useState(false);

  const sessions = sessionsFor(plan, today, preferences);
  const kind = kindOfDay(sessions);
  // The biggest one that's still to do. The others are listed below it.
  const workout = plan.workouts
    .filter((w) => w.planned_date === today && w.workout_id === null)
    .sort((a, b) => b.minutes * b.rpe - a.minutes * a.rpe)[0];
  const others = sessions.filter((s) => s.key !== `planned ${workout?.id}`);
  const logged = workouts.some((w) => w.workout_date === today);

  function content() {
    if (workout) {
      return (
        <Suggestion
          key={workout.id}
          workout={workout}
          kind={kind}
          week={plan.week_start}
          run={run}
        />
      );
    }
    if (sessions.length > 0) {
      return sessions.every((s) => s.done) ? (
        <Message
          title="Done for today"
          text="Everything you had for today is logged."
        />
      ) : (
        <Message
          title={
            plan.events.some((e) => e.event_date === today)
              ? "Event day"
              : `Today is ${kind}`
          }
          text={
            plan.planned ? "The app isn't adding anything to this." : undefined
          }
        >
          <Link href="/log" className={WHITE_BUTTON}>
            Log it
          </Link>
        </Message>
      );
    }
    if (!user?.weekly_hours || !user.plan_start) {
      return (
        <Message
          title="Set up your week"
          text="Say how much you train and which days are free, and a workout for each day shows up here."
        >
          <Link href="/plan" className={WHITE_BUTTON}>
            Set it up
          </Link>
        </Message>
      );
    }
    if (!plan.kind) {
      return (
        <Message
          title={`Your plan starts ${formatDate(user.plan_start)}`}
          text="Until then, log whatever you do."
        >
          <Link href="/log" className={WHITE_BUTTON}>
            Log a workout
          </Link>
        </Message>
      );
    }
    if (!plan.planned) {
      return (
        <Message
          title="This week isn't planned yet"
          text={
            plan.question
              ? "The app has a question about your last few days first."
              : "It's planned around your practices, with nothing added on your days off."
          }
        >
          {plan.question ? (
            <Link href={`/plan?day=${today}`} className={WHITE_BUTTON}>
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
              className={WHITE_BUTTON}
            >
              {planning ? "Planning…" : "Plan this week"}
            </button>
          )}
        </Message>
      );
    }
    return (
      <Message
        title={logged ? "Done for today" : "Today is a rest day"}
        text={
          logged
            ? "Nothing was planned, and what you did is logged."
            : "Nothing is planned. Rest is when the training pays off, so there's no need to fill it."
        }
      />
    );
  }

  return (
    <section
      aria-label="Today"
      className="on-brand space-y-3 rounded-xl bg-brand p-4 text-white sm:p-6"
    >
      {content()}
      {others.length > 0 && (
        <div className="card space-y-2 p-3 text-foreground">
          {workout && <h3 className="text-sm text-muted">Also today</h3>}
          <SessionList sessions={others} />
        </div>
      )}
    </section>
  );
}

function WeekCard({ plan }: { plan: PlanWeek }) {
  const { workouts, today } = useAppData();
  const { doneMinutes, totalMinutes, counts } = weekProgress(plan, workouts);
  const load = summarizeLoad(workouts, today);
  const percent = totalMinutes
    ? Math.min((doneMinutes / totalMinutes) * 100, 100)
    : 0;

  return (
    <section className="card card-wide space-y-2 p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-bold">This week</h2>
        {plan.kind && (
          <span className="text-sm text-muted">{KINDS[plan.kind]}</span>
        )}
      </div>
      <p className="tabular-nums">
        <span className="text-xl font-bold">{formatHours(doneMinutes)}</span>
        {totalMinutes ? ` of ${formatHours(totalMinutes)} done` : " done"}
      </p>
      {totalMinutes && (
        <div
          role="progressbar"
          aria-label="Training time this week"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(percent)}
          className="h-2 overflow-hidden rounded-full bg-track"
        >
          <div
            className="h-full rounded-full bg-good"
            style={{ width: `${percent}%` }}
          />
        </div>
      )}
      {counts.length > 0 && (
        <p className="text-sm text-muted">{counts.join(", ")}</p>
      )}
      {plan.out_of_date && (
        <p className="text-sm font-semibold">
          Your practices or events changed after this week was planned.{" "}
          <Link href={`/plan?day=${today}`} className="text-primary">
            Plan it again
          </Link>
        </p>
      )}
      {load.changePercent !== null && (
        <p className="text-sm">
          The last 7 days were{" "}
          {load.changePercent < -20
            ? "lighter than"
            : load.changePercent > 30
              ? "heavier than"
              : "close to"}{" "}
          <Link href="/progress" className="font-semibold text-primary">
            your usual
          </Link>
          .
        </p>
      )}
    </section>
  );
}

function TomorrowCard({ plan, day }: { plan: PlanWeek; day: string }) {
  const { preferences } = useAppData();
  const sessions = sessionsFor(plan, day, preferences);

  return (
    <section className="card card-wide space-y-2 p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-bold">Tomorrow</h2>
        <Link
          href={`/plan?day=${day}`}
          className="-my-3 py-3 text-sm font-semibold text-primary"
        >
          Open in plan
        </Link>
      </div>
      {sessions.length > 0 ? (
        <SessionList sessions={sessions} />
      ) : (
        <p className="text-muted">{plan.planned ? "Rest" : "Nothing planned"}</p>
      )}
      {plan.kind && !plan.planned && day === plan.week_start && (
        <p className="text-sm">Next week isn&apos;t planned yet.</p>
      )}
    </section>
  );
}

export default function TodayPage() {
  const { today } = useAppData();
  const week = today && mondayOf(today);
  // Two weeks, because tomorrow can be in the next one.
  const { weeks, error, run } = usePlans(week, 2);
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
          className="rounded-xl border border-danger bg-danger-surface p-4 text-danger"
        >
          {error}
        </p>
      )}

      {!plan ? (
        !error && <p className="text-muted">Loading…</p>
      ) : (
        <>
          <WeekStrip plan={plan} />
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <TodayCard plan={plan} run={run} />
            <div className="min-w-0 space-y-4">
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
