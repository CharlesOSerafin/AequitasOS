"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { errorMessage, isLoggedOut, useAppData } from "@/components/AppData";
import DaySessions from "@/components/plan/DaySessions";
import EventsCard from "@/components/plan/EventsCard";
import MonthGrid, { KINDS } from "@/components/plan/MonthGrid";
import ScheduleForm from "@/components/plan/ScheduleForm";
import TeamSessionForm from "@/components/plan/TeamSessionForm";
import TrainingWeekForm from "@/components/plan/TrainingWeekForm";
import {
  addEvent,
  addSchedule,
  addTeamSession,
  clearPlan,
  getEvents,
  getPlans,
  planWeek,
} from "@/lib/api";
import { addDays, formatDate, mondayOf } from "@/lib/training";
import type { PlanEvent, PlanWeek } from "@/lib/types";

const FOCUSES = [
  ["", "No focus"],
  ["rowing", "Rowing"],
  ["running", "Running"],
  ["biking", "Biking"],
  ["lifting", "Lifting"],
];

// The same as WEEKS_AHEAD in the API.
const WEEKS_AHEAD = 4;

function hours(minutes: number): string {
  return `${(minutes / 60).toLocaleString(undefined, { maximumFractionDigits: 1 })} h`;
}

function PlanForm({
  plan,
  onPlan,
  onClear,
}: {
  plan: PlanWeek;
  onPlan: (focus: string | null, answer: boolean) => Promise<boolean>;
  onClear: () => void;
}) {
  const [focus, setFocus] = useState(plan.focus ?? "");
  const [answer, setAnswer] = useState(false);
  const [busy, setBusy] = useState(false);
  const { question } = plan;

  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        await onPlan(focus || null, answer);
        setBusy(false);
      }}
    >
      {question && (
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            className="mt-1 size-5 shrink-0"
            checked={answer}
            onChange={(e) => setAnswer(e.target.checked)}
          />
          <span>
            {question.kind === "break" ? (
              <>
                Nothing is logged since{" "}
                {question.last_logged && formatDate(question.last_logged)}. Tick
                this if you really took that time off, and the plan starts with
                two lighter weeks.
              </>
            ) : (
              <>
                Little of last week is logged. Tick this if you missed most of
                it, and this week won&apos;t ask for more than last week did.
              </>
            )}
          </span>
        </label>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <label className="field-label min-w-36 flex-1">
          <span>Focus</span>
          <select
            className="field"
            value={focus}
            onChange={(e) => setFocus(e.target.value)}
          >
            {FOCUSES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button
          disabled={busy}
          className={`button ${plan.planned ? "" : "button-primary"}`}
        >
          {busy ? "Planning…" : plan.planned ? "Plan again" : "Plan this week"}
        </button>
        {plan.planned && (
          <button
            type="button"
            onClick={onClear}
            className="button button-quiet button-danger"
          >
            Remove plan
          </button>
        )}
      </div>
      <p className="text-sm text-muted">
        {plan.planned
          ? "Planning again replaces the workouts from today on, with any changes you made to them."
          : "A focus changes what the workouts are, not how much you train. Add your practices first."}
      </p>
    </form>
  );
}

// The first day of the month that many months from this one.
function shiftMonth(day: string, months: number): string {
  const [year, month] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + months, 1))
    .toISOString()
    .slice(0, 10);
}

// The last day of the month a day is in.
function endOfMonth(day: string): string {
  return addDays(shiftMonth(day, 1), -1);
}

function weeksBetween(first: string, last: string): number {
  let count = 1;
  while (addDays(first, count * 7) <= last) count++;
  return count;
}

// How the week adds up, and the button that plans it.
function WeekSummary({
  plan,
  run,
}: {
  plan: PlanWeek;
  run: (action: () => Promise<unknown>) => Promise<boolean>;
}) {
  const { user, today } = useAppData();
  const week = plan.week_start;
  const over = addDays(week, 6) < today;
  const tooFar = week > addDays(today, WEEKS_AHEAD * 7);
  const planned = plan.workouts.reduce((sum, w) => sum + w.minutes, 0);

  return (
    <section className="card card-wide min-w-0 space-y-3 p-4">
      <div>
        <h3 className="text-xl font-bold">
          {plan.kind ? KINDS[plan.kind] : "Before your plan starts"}
        </h3>
        {plan.kind && plan.share && (
          <p className="text-sm text-muted">
            {Math.round(plan.share * 100)}% of your usual load
          </p>
        )}
      </div>
      <p className="tabular-nums">
        {hours(plan.team_minutes + plan.event_minutes)} already set
        {plan.planned && ` and ${hours(planned)} from the app`}
        {user?.max_weekly_hours ? `, with ${user.max_weekly_hours} h at most` : ""}
        .
      </p>
      {plan.note && <p>{plan.note}</p>}
      {plan.out_of_date && !over && (
        <p className="font-semibold">
          Your practices or events changed after this week was planned. Plan again to fit
          them.
        </p>
      )}
      {plan.warnings.map((warning) => (
        <p key={warning} className="font-semibold">
          {warning}
        </p>
      ))}
      {tooFar ? (
        <p className="text-sm text-muted">
          The app plans up to {WEEKS_AHEAD} weeks ahead. You can add practices
          already.
        </p>
      ) : (
        plan.kind &&
        !over && (
          <PlanForm
            // Start over for each week, and once it's planned.
            key={`${week} ${plan.planned}`}
            plan={plan}
            onPlan={(focus, answer) =>
              run(() => planWeek(week, { today, focus, answer }))
            }
            onClear={() => run(() => clearPlan(week))}
          />
        )
      )}
    </section>
  );
}

export default function PlanPage() {
  const router = useRouter();
  const { user, workouts, today } = useAppData();
  const [view, setView] = useState<"month" | "week">("month");
  // Null for today, also after midnight.
  const [picked, setPicked] = useState<string | null>(null);
  const [adding, setAdding] = useState<"one" | "many">("one");
  const [weeks, setWeeks] = useState<PlanWeek[]>([]);
  const [events, setEvents] = useState<PlanEvent[]>([]);
  const [error, setError] = useState("");

  const day = picked ?? today;
  const week = day && mondayOf(day);
  const monthly = view === "month";
  const start = monthly && day ? mondayOf(shiftMonth(day, 0)) : week;
  const count = monthly && day ? weeksBetween(start, endOfMonth(day)) : 1;
  const ready = Boolean(user?.weekly_hours && user.plan_start);

  // Logged workouts tick off the plan, so look again when they change.
  useEffect(() => {
    if (!start) return;
    let current = true;
    Promise.all([getPlans(start, count, today), getEvents()])
      .then(([foundWeeks, foundEvents]) => {
        if (!current) return;
        setWeeks(foundWeeks);
        setEvents(foundEvents);
      })
      .catch((err) => {
        if (!current) return;
        if (isLoggedOut(err)) router.push("/login");
        else setError(errorMessage(err));
      });
    return () => {
      current = false;
    };
  }, [start, count, today, user, workouts, router]);

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setError("");
    try {
      await action();
      const [foundWeeks, foundEvents] = await Promise.all([
        getPlans(start, count, today),
        getEvents(),
      ]);
      setWeeks(foundWeeks);
      setEvents(foundEvents);
      return true;
    } catch (err) {
      if (isLoggedOut(err)) router.push("/login");
      else setError(errorMessage(err));
      return false;
    }
  }

  if (!day) return null;

  // Until the next month or week has loaded, this one is still in `weeks`.
  const loaded = monthly
    ? weeks.length === count && weeks[0].week_start === start
    : true;
  const plan = loaded ? weeks.find((w) => w.week_start === week) : undefined;
  const thisWeek = mondayOf(today);

  function move(step: number) {
    setPicked(monthly ? shiftMonth(day, step) : addDays(week, step * 7));
  }

  const title = monthly
    ? new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, {
        timeZone: "UTC",
        month: "long",
        year: "numeric",
      })
    : week === thisWeek
      ? "This week"
      : week === addDays(thisWeek, 7)
        ? "Next week"
        : `${formatDate(week)} to ${formatDate(addDays(week, 6))}`;

  return (
    <>
      <h1 className="sr-only">Plan</h1>

      <div className="flex items-center gap-2">
        <div role="group" aria-label="View" className="flex flex-1 gap-1">
          {(["month", "week"] as const).map((name) => (
            <button
              key={name}
              onClick={() => setView(name)}
              aria-pressed={view === name}
              className={`button flex-1 capitalize sm:flex-none ${view === name ? "button-primary" : ""}`}
            >
              {name}
            </button>
          ))}
        </div>
        <button
          onClick={() => setPicked(null)}
          disabled={day === today}
          className="button"
        >
          Today
        </button>
      </div>

      <div className="flex items-center justify-between gap-2">
        <button
          onClick={() => move(-1)}
          aria-label={monthly ? "Month before" : "Week before"}
          className="button button-quiet text-xl"
        >
          ‹
        </button>
        <h2 className="text-center text-lg font-bold">{title}</h2>
        <button
          onClick={() => move(1)}
          aria-label={monthly ? "Month after" : "Week after"}
          className="button button-quiet text-xl"
        >
          ›
        </button>
      </div>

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
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="min-w-0 space-y-4">
            {monthly ? (
              <>
                <MonthGrid
                  weeks={weeks}
                  month={day.slice(0, 7)}
                  selected={day}
                  onSelect={setPicked}
                />
                <DaySessions key={day} plan={plan} day={day} run={run} />
              </>
            ) : (
              <>
                {/* Beside the days on a computer. */}
                <div className="lg:hidden">
                  {ready && <WeekSummary plan={plan} run={run} />}
                </div>
                {[0, 1, 2, 3, 4, 5, 6].map((n) => (
                  <DaySessions
                    key={addDays(week, n)}
                    plan={plan}
                    day={addDays(week, n)}
                    run={run}
                  />
                ))}
              </>
            )}
          </div>

          <div className="min-w-0 space-y-4">
            {!ready && <TrainingWeekForm />}
            {ready && (
              <div className={monthly ? "" : "max-lg:hidden"}>
                <WeekSummary plan={plan} run={run} />
              </div>
            )}

            <EventsCard
              events={events}
              day={day}
              onSelect={setPicked}
              onAdd={(data) => run(() => addEvent(data))}
            />

            <section className="card card-wide space-y-3 p-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-bold">
                  {adding === "one" ? "Add a practice" : "Paste a schedule"}
                </h3>
                <button
                  onClick={() => setAdding(adding === "one" ? "many" : "one")}
                  className="-my-2 min-h-11 cursor-pointer text-sm font-semibold text-primary"
                >
                  {adding === "one" ? "Paste a schedule" : "Add just one"}
                </button>
              </div>
              {adding === "one" ? (
                <>
                  <TeamSessionForm
                    key={day}
                    day={day}
                    onSave={(data, times) =>
                      run(() => addTeamSession({ ...data, weeks: times }))
                    }
                  />
                  <p className="text-sm text-muted">
                    Without a length, a practice counts as 90 minutes and a lift
                    as 45. If you&apos;re not sure how hard it is, the app keeps
                    its own hard sessions away from it.
                  </p>
                </>
              ) : (
                <ScheduleForm
                  onAdd={async (sessions) => {
                    let added = 0;
                    const saved = await run(async () => {
                      added = (await addSchedule(sessions)).length;
                    });
                    return saved ? added : null;
                  }}
                />
              )}
            </section>

            <p className="text-sm text-muted">
              The app&apos;s workouts are suggestions from fixed rules, not
              medical advice. Your coach and athletic trainer come first. Stop
              if you feel sharp pain, chest pain or faint, and rest while you
              have a fever.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
