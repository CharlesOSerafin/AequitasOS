"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { errorMessage, isLoggedOut, useAppData } from "@/components/AppData";
import { PlannedRow, TeamRow } from "@/components/plan/PlanRows";
import TeamSessionForm from "@/components/plan/TeamSessionForm";
import TrainingWeekForm from "@/components/plan/TrainingWeekForm";
import {
  addTeamSession,
  clearPlan,
  deleteTeamSession,
  dropPlanned,
  getPlan,
  planWeek,
  updatePlanned,
  updateTeamSession,
} from "@/lib/api";
import { addDays, formatDate, mondayOf } from "@/lib/training";
import type { PlanWeek } from "@/lib/types";

const KINDS = {
  easy: "Easy week",
  hard: "Hard week",
  medium: "Medium week",
  return: "Easing back in",
};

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
          : "A focus changes what the workouts are, not how much you train. Add your team practices first."}
      </p>
    </form>
  );
}

export default function PlanPage() {
  const router = useRouter();
  const { user, workouts, today } = useAppData();
  const [weeksAhead, setWeeksAhead] = useState(0);
  const [plan, setPlan] = useState<PlanWeek | null>(null);
  const [error, setError] = useState("");

  const week = today && addDays(mondayOf(today), weeksAhead * 7);
  const ready = Boolean(user?.weekly_hours && user.plan_start);

  // Logged workouts tick off the plan, so look again when they change.
  useEffect(() => {
    if (!week) return;
    let current = true;
    getPlan(week, today)
      .then((found) => current && setPlan(found))
      .catch((err) => {
        if (!current) return;
        if (isLoggedOut(err)) router.push("/login");
        else setError(errorMessage(err));
      });
    return () => {
      current = false;
    };
  }, [week, today, user, workouts, router]);

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setError("");
    try {
      await action();
      setPlan(await getPlan(week, today));
      return true;
    } catch (err) {
      if (isLoggedOut(err)) router.push("/login");
      else setError(errorMessage(err));
      return false;
    }
  }

  if (!week) return null;

  // What's on screen is still the last week until the next one loads.
  const shown = plan?.week_start === week ? plan : null;
  const over = addDays(week, 6) < today;
  const planned = shown?.workouts.reduce((sum, w) => sum + w.minutes, 0) ?? 0;
  const days = [0, 1, 2, 3, 4, 5, 6].map((n) => addDays(week, n));

  return (
    <>
      <h1 className="sr-only">Plan</h1>

      <div className="flex items-center justify-between gap-2">
        <button
          onClick={() => setWeeksAhead(weeksAhead - 1)}
          aria-label="Week before"
          className="button button-quiet text-xl"
        >
          ‹
        </button>
        <h2 className="text-center font-bold">
          {weeksAhead === 0
            ? "This week"
            : weeksAhead === 1
              ? "Next week"
              : `${formatDate(week)} to ${formatDate(addDays(week, 6))}`}
        </h2>
        <button
          onClick={() => setWeeksAhead(weeksAhead + 1)}
          disabled={weeksAhead >= WEEKS_AHEAD}
          aria-label="Week after"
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

      {!ready && <TrainingWeekForm />}

      {!shown ? (
        !error && <p className="text-muted">Loading the week…</p>
      ) : (
        // On a phone the practice form moves below the days once they're planned.
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[auto_1fr]">
          {ready && (
            <section className="card card-wide min-w-0 space-y-3 p-4 lg:col-start-2">
              <div>
                <h3 className="text-xl font-bold">
                  {shown.kind ? KINDS[shown.kind] : "Before your plan starts"}
                </h3>
                {shown.kind && shown.share && (
                  <p className="text-sm text-muted">
                    {Math.round(shown.share * 100)}% of your usual load
                  </p>
                )}
              </div>
              <p className="tabular-nums">
                {hours(shown.team_minutes)} with the team
                {shown.planned && ` and ${hours(planned)} from the app`}
                {user?.max_weekly_hours
                  ? `, with ${user.max_weekly_hours} h at most`
                  : ""}
                .
              </p>
              {shown.note && <p>{shown.note}</p>}
              {shown.out_of_date && !over && (
                <p className="font-semibold">
                  Your practices changed after this week was planned. Plan
                  again to fit them.
                </p>
              )}
              {shown.warnings.map((warning) => (
                <p key={warning} className="font-semibold">
                  {warning}
                </p>
              ))}
              {shown.kind && !over && (
                <PlanForm
                  // Start over for each week, and once it's planned.
                  key={`${week} ${shown.planned}`}
                  plan={shown}
                  onPlan={(focus, answer) =>
                    run(() => planWeek(week, { today, focus, answer }))
                  }
                  onClear={() => run(() => clearPlan(week))}
                />
              )}
            </section>
          )}

          <section
            className={`card card-wide min-w-0 space-y-3 p-4 lg:col-start-2 ${
              shown.planned ? "max-lg:order-last" : ""
            }`}
          >
            <h3 className="font-bold">Add a team practice</h3>
            <TeamSessionForm
              key={week}
              day={weeksAhead === 0 ? today : week}
              onSave={(data, weeks) =>
                run(() => addTeamSession({ ...data, weeks }))
              }
            />
            <p className="text-sm text-muted">
              Without a length, a practice counts as 90 minutes and a lift as
              45. If you&apos;re not sure how hard it is, the app keeps its
              own hard sessions away from it.
            </p>
          </section>

          <div className="min-w-0 space-y-4 lg:col-start-1 lg:row-span-2 lg:row-start-1">
            <ul className="space-y-3">
              {days.map((day) => {
                const team = shown.team.filter((s) => s.session_date === day);
                const own = shown.workouts.filter((w) => w.planned_date === day);

                return (
                  <li key={day} className="space-y-1.5">
                    <h3
                      className={`text-sm font-semibold ${day === today ? "text-primary" : "text-muted"}`}
                    >
                      {day === today ? "Today, " : ""}
                      {formatDate(day)}
                      {team.length + own.length === 0 && (
                        <span className="font-normal text-muted">
                          {shown.planned && day >= today
                            ? " · Rest"
                            : " · Nothing planned"}
                        </span>
                      )}
                    </h3>
                    {team.length + own.length > 0 && (
                      <ul className="card card-wide divide-y divide-line overflow-hidden">
                        {team.map((session) => (
                          <TeamRow
                            key={`team ${session.id}`}
                            session={session}
                            onSave={(data) =>
                              run(() => updateTeamSession(session.id, data))
                            }
                            onDelete={() =>
                              run(() => deleteTeamSession(session.id))
                            }
                          />
                        ))}
                        {own.map((workout) => (
                          <PlannedRow
                            key={`own ${workout.id}`}
                            workout={workout}
                            week={week}
                            onChange={(data) =>
                              run(() => updatePlanned(workout.id, data))
                            }
                            onDrop={() => run(() => dropPlanned(workout.id))}
                          />
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="text-sm text-muted">
              These are suggestions from fixed rules, not medical advice. Your
              coach and athletic trainer come first. Stop if you feel sharp
              pain, chest pain or faint, and rest while you have a fever.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
