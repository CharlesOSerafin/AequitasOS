"use client";

import { Suspense, useState } from "react";
import { CaretLeft, CaretRight } from "@phosphor-icons/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAppData } from "@/components/AppData";
import Figure from "@/components/Figure";
import DaySessions from "@/components/plan/DaySessions";
import MonthGrid, { KINDS } from "@/components/plan/MonthGrid";
import ScheduleForm from "@/components/plan/ScheduleForm";
import TeamSessionForm from "@/components/plan/TeamSessionForm";
import TrainingWeekForm from "@/components/plan/TrainingWeekForm";
import { Pauses } from "@/components/plan/DailyCheck";
import { AdjustOffer } from "@/components/plan/PlannedChanges";
import { usePlans } from "@/components/plan/usePlans";
import {
  addSchedule,
  addTeamSession,
  clearPlan,
  planWeek,
} from "@/lib/api";
import { formatHours } from "@/lib/today";
import { addDays, formatDate, mondayOf } from "@/lib/training";
import type { PlanWeek } from "@/lib/types";

const FOCUSES = [
  ["", "No focus"],
  ["rowing", "Rowing"],
  ["running", "Running"],
  ["biking", "Biking"],
  ["lifting", "Lifting"],
];

// The same as WEEKS_AHEAD in the API.
const WEEKS_AHEAD = 4;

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
          ? "Replaces the workouts from today on."
          : "Add your practices first."}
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
        <h3 className="text-lg font-semibold">
          {plan.kind ? KINDS[plan.kind] : "Before your plan starts"}
        </h3>
        {plan.kind && plan.share && (
          <p className="text-sm text-muted">
            {Math.round(plan.share * 100)}% of your usual load
          </p>
        )}
      </div>
      <dl className="flex flex-wrap gap-x-7 gap-y-2">
        <Figure
          label="Practices"
          value={formatHours(plan.team_minutes + plan.event_minutes)}
        />
        {plan.planned && <Figure label="Added" value={formatHours(planned)} />}
        {user?.max_weekly_hours && (
          <Figure
            label="Limit"
            value={formatHours(user.max_weekly_hours * 60)}
          />
        )}
      </dl>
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

function PlanPage() {
  const params = useSearchParams();
  const { user, today } = useAppData();
  const [view, setView] = useState<"month" | "week">("month");
  // Null for today, also after midnight.
  const [picked, setPicked] = useState<string | null>(() => {
    const asked = params.get("day") ?? "";
    return /^\d{4}-\d{2}-\d{2}$/.test(asked) && !isNaN(Date.parse(asked))
      ? asked
      : null;
  });
  const [adding, setAdding] = useState<"one" | "many">("one");

  const day = picked ?? today;
  const week = day && mondayOf(day);
  const monthly = view === "month";
  const start = monthly && day ? mondayOf(shiftMonth(day, 0)) : week;
  const count = monthly && day ? weeksBetween(start, endOfMonth(day)) : 1;
  const plans = usePlans(start, count);
  const { weeks, error, run } = plans;
  const ready = Boolean(user?.weekly_hours && user.plan_start);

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

      <div className="flex items-center gap-1 max-sm:pb-1">
        <button
          onClick={() => move(-1)}
          aria-label={monthly ? "Month before" : "Week before"}
          className="button button-quiet -ml-3"
        >
          <CaretLeft size={20} />
        </button>
        <h2 className="min-w-0 truncate font-semibold">{title}</h2>
        <button
          onClick={() => move(1)}
          aria-label={monthly ? "Month after" : "Week after"}
          className="button button-quiet"
        >
          <CaretRight size={20} />
        </button>
        {day !== today && (
          <button onClick={() => setPicked(null)} className="link px-2">
            Today
          </button>
        )}
        <div
          role="group"
          aria-label="View"
          className="ml-auto flex shrink-0 rounded-full bg-surface p-1"
        >
          {(["month", "week"] as const).map((name) => (
            <button
              key={name}
              onClick={() => setView(name)}
              aria-pressed={view === name}
              className={`min-h-9 cursor-pointer rounded-full px-3 text-sm font-semibold capitalize ${
                view === name ? "bg-track" : "text-muted"
              }`}
            >
              {name}
            </button>
          ))}
        </div>
      </div>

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
          {!ready && <TrainingWeekForm />}
          <Pauses plan={plan} plans={plans} />
          <div className="grid items-start gap-2 sm:gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <div className="min-w-0 space-y-3 sm:space-y-4">
              {plans.offer === week && (
                <section className="card card-wide p-4">
                  <AdjustOffer week={week} plans={plans} />
                </section>
              )}
              {monthly ? (
                <>
                  <MonthGrid
                    weeks={weeks}
                    month={day.slice(0, 7)}
                    selected={day}
                    onSelect={setPicked}
                  />
                  <DaySessions key={day} plan={plan} day={day} plans={plans} />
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
                      plans={plans}
                    />
                  ))}
                </>
              )}
            </div>

            <div className="min-w-0 space-y-3 sm:space-y-4">
              {ready && (
                <div className={monthly ? "" : "max-lg:hidden"}>
                  <WeekSummary plan={plan} run={run} />
                </div>
              )}

              <section className="card card-wide space-y-3 p-4">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="font-bold">
                    {adding === "one" ? "Add a practice" : "Paste a schedule"}
                  </h3>
                  <button
                    onClick={() => setAdding(adding === "one" ? "many" : "one")}
                    className="link"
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
                    <p className="text-xs text-muted">
                      Without a length, a practice counts as 90 min and a lift as 45.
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

              <Link href="/progress" className="link">
                Races and events
              </Link>

              <p className="text-xs text-muted">
                Suggestions, not medical advice. Your coach and athletic trainer
                come first. Stop if you feel sharp pain, chest pain or faint, and
                rest while you have a fever.
              </p>
            </div>
          </div>
        </>
      )}
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <PlanPage />
    </Suspense>
  );
}
