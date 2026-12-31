"use client";

import { useState } from "react";
import { useAppData } from "@/components/AppData";
import type { Plans } from "@/components/plan/usePlans";
import { catchUp, easeBackIn, endPause, pickVersion, saveCheck } from "@/lib/api";
import { plannedName } from "@/lib/today";
import { addDays, formatDate } from "@/lib/training";
import type { PlannedWorkout, PlanWeek } from "@/lib/types";

const FEELINGS = [
  ["good", "Good"],
  ["ok", "OK"],
  ["rough", "Rough"],
] as const;

function Offer({
  title,
  text,
  children,
}: {
  title: string;
  text?: string;
  children: React.ReactNode;
}) {
  return (
    <div role="group" aria-label={title} className="space-y-3">
      <p className="text-sm">
        <span className="font-semibold">{title}</span>{" "}
        {text && <span className="text-muted">{text}</span>}
      </p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

// One question or offer at a time: coming back from time off, how the user
// feels, an easier day if that's rough, and otherwise what yesterday means for
// the days ahead.
export default function DailyCheck({
  plan,
  workout,
  plans,
}: {
  plan: PlanWeek;
  // What's left to do today, if anything.
  workout?: PlannedWorkout;
  plans: Plans;
}) {
  const { today, notify } = useAppData();
  const [busy, setBusy] = useState(false);
  const { check, advice, comeback } = plan;

  async function act(action: () => Promise<unknown>) {
    setBusy(true);
    const done = await action();
    setBusy(false);
    return done;
  }
  const version = (of: PlannedWorkout, kind: "easy" | "rest") =>
    act(() =>
      plans.change(of, plan.week_start, () => pickVersion(of.id, kind))
    );
  const leave = () =>
    act(() => plans.run(() => saveCheck({ today, settled: true })));

  if (comeback) {
    const { last_logged, sport } = comeback;
    const until = formatDate(comeback.until);
    return (
      <Offer
        title={
          last_logged
            ? `Nothing logged since ${formatDate(last_logged)}.`
            : "Ease back in?"
        }
        text={`${last_logged ? "If you were off, your" : "Your"} ${sport ? `${sport} ` : ""}workouts through ${until} can start light and build up${sport === "lifting" ? "" : ", with hard sessions after that"}.${plan.team.length ? " Practices stay as they are." : ""}`}
      >
        <button
          disabled={busy}
          onClick={async () => {
            if (await act(() => plans.run(() => easeBackIn(today)))) {
              notify("Workouts made lighter");
            }
          }}
          className="button button-primary"
        >
          Ease back in
        </button>
        <button disabled={busy} onClick={leave} className="button">
          {last_logged ? "I wasn't off" : "Keep the plan"}
        </button>
      </Offer>
    );
  }

  if (workout && !check?.feel) {
    return (
      <div
        role="group"
        aria-label="How do you feel?"
        className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2"
      >
        <p className="text-sm font-semibold">How do you feel?</p>
        <div className="grid grid-cols-3 gap-2">
          {FEELINGS.map(([feel, name]) => (
            <button
              key={feel}
              disabled={busy}
              onClick={() =>
                act(() => plans.run(() => saveCheck({ today, feel })))
              }
              className="button px-3"
            >
              {name}
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (check?.settled) return null;

  if (check?.feel === "rough") {
    if (!workout || workout.changed) return null;
    return (
      <Offer
        title="Go easier today?"
        text={
          workout.has_easy
            ? "An easy version keeps you moving. Rest is fine too."
            : "This one is easy already. Rest is fine too."
        }
      >
        {workout.has_easy && (
          <button
            disabled={busy}
            onClick={() => version(workout, "easy")}
            className="button button-primary"
          >
            Easy version
          </button>
        )}
        <button
          disabled={busy}
          onClick={() => version(workout, "rest")}
          className="button"
        >
          Rest
        </button>
        <button disabled={busy} onClick={leave} className="button button-quiet">
          Keep it
        </button>
      </Offer>
    );
  }

  const about = plan.workouts.find((w) => w.id === advice?.workout_id);
  if (!advice || !about) return null;

  if (advice.kind === "more") {
    return (
      <Offer
        title="You did more than planned yesterday."
        text="A shorter, easier session today would balance it."
      >
        <button
          disabled={busy}
          onClick={() => version(about, "easy")}
          className="button button-primary"
        >
          Easy version
        </button>
        <button disabled={busy} onClick={leave} className="button">
          Keep it
        </button>
      </Offer>
    );
  }

  const day =
    advice.day === today
      ? "today"
      : advice.day === addDays(today, 1)
        ? "tomorrow"
        : `on ${formatDate(advice.day)}`;
  return (
    <Offer
      title={`Yesterday's session wasn't logged: ${plannedName(about)}.`}
      text={`If you missed it, it still fits ${day} in place of an easy one.`}
    >
      <button
        disabled={busy}
        onClick={async () => {
          if (await act(() => plans.run(() => catchUp(today)))) {
            notify("Workout moved");
          }
        }}
        className="button button-primary"
      >
        Move it
      </button>
      <button disabled={busy} onClick={leave} className="button">
        Leave it
      </button>
    </Offer>
  );
}

// What's stopped for pain or illness, and the way back.
export function Pauses({ plan, plans }: { plan: PlanWeek; plans: Plans }) {
  const { today } = useAppData();
  const [busy, setBusy] = useState(false);
  // A plan kept on this device from before there were pauses has none.
  if (!plan.pauses?.length) return null;

  return (
    <section aria-label="Paused" className="card card-wide space-y-3 p-4">
      {plan.pauses.map((pause) => (
        <div key={pause.id} className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-semibold">
              {pause.sport
                ? `${pause.sport[0].toUpperCase()}${pause.sport.slice(1)} is paused`
                : "Training is paused"}
            </p>
            <p className="text-sm text-muted">
              {pause.reason === "pain" ? "Pain" : "Sick"} since{" "}
              {pause.started === today ? "today" : formatDate(pause.started)}.
              {pause.reason === "pain" &&
                " If it doesn't settle in a few days, get it looked at."}
            </p>
          </div>
          <button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await plans.endPause(plan, () => endPause(pause.id, today));
              setBusy(false);
            }}
            className="button shrink-0"
          >
            I&apos;m better
          </button>
        </div>
      ))}
    </section>
  );
}
