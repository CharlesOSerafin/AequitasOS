"use client";

import { useState } from "react";
import { useAppData } from "@/components/AppData";
import Figure from "@/components/Figure";
import type { Plans } from "@/components/plan/usePlans";
import { answerReview, getCurrentUser } from "@/lib/api";
import { formatHours } from "@/lib/today";
import { addDays, formatDate } from "@/lib/training";
import type { PlanWeek } from "@/lib/types";

// The same as in app/review.py in the API.
const REASONS: Record<string, string> = {
  fine: "You did the week and it felt fine, so there's room for a little more.",
  limit: "You did the week and it felt fine. You're at your maximum hours already.",
  hard: "The week felt harder than it was meant to, so a little less would help you recover.",
  hard_short:
    "It felt hard and a lot of it isn't logged. Nothing changes after one week like that.",
  less: "A lot of the week isn't logged. Nothing changes after one week like that.",
  less_again:
    "You've done much less than planned two weeks in a row, so a smaller week may fit you better.",
  close: "You came close to the plan, so nothing changes.",
  easy: "You did the week. Easy weeks are meant to feel easy, so nothing changes.",
  unknown:
    "You did the week. Argo can't tell how it felt, so nothing changes. Tap how you feel each day, or rate your workouts.",
  off: "You were off for part of it, so nothing changes.",
  special: "It wasn't a usual week, so nothing changes.",
  part: "It was only planned for the last days, so nothing changes.",
};

// Where workouts may be missing from the log.
const SHORT = ["hard_short", "less", "less_again"];

// A look back at the week, with a small change to offer.
export default function Review({
  plan,
  plans,
}: {
  plan: PlanWeek;
  plans: Plans;
}) {
  const { today, updateUser, notify } = useAppData();
  const [busy, setBusy] = useState(false);
  const { review } = plan;
  // A plan kept on this device from before there were reviews has none.
  if (!review) return null;

  const { week_start: week, hours, new_hours: newHours } = review;
  const isNow = week === plan.week_start;
  const changes = newHours !== hours;
  const asHours = (value: number) => formatHours(value * 60);
  const felt = [
    review.good && `${review.good} good`,
    review.ok && `${review.ok} OK`,
    review.rough && `${review.rough} rough`,
  ].filter(Boolean);

  async function answer(value: number) {
    setBusy(true);
    const saved = await plans.run(async () => {
      await answerReview(week, value, today);
      updateUser(await getCurrentUser());
    });
    setBusy(false);
    if (saved && value !== hours) {
      notify(`Your usual week is now ${asHours(value)}`);
    }
  }

  return (
    <section aria-label="Week in review" className="card card-wide space-y-4 p-4 sm:p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-semibold">
          {isNow ? "Your week" : "Last week"}
        </h2>
        <p className="text-sm text-muted">
          {formatDate(week)} to {formatDate(addDays(week, 6))}
        </p>
      </div>
      <dl className="flex flex-wrap gap-x-7 gap-y-3">
        <Figure
          label="Time"
          value={formatHours(review.done_minutes)}
          unit={`of ${formatHours(review.planned_minutes)}`}
        />
        <Figure
          label="Sessions"
          value={`${review.sessions_done}/${review.sessions}`}
        />
        <Figure
          label="Load"
          value={`${Math.round(review.share * 100)}%`}
          unit="of plan"
        />
        {felt.length > 0 && <Figure label="Felt" value={felt.join(", ")} />}
      </dl>
      <p className="text-sm">
        {REASONS[review.reason]}
        {SHORT.includes(review.reason) &&
          " If you did more, log it first and this updates."}
      </p>
      {changes && (
        <p className="text-sm text-muted">
          Your usual week would go from {asHours(hours)} to {asHours(newHours)}.
          {review.next_planned &&
            ` ${isNow ? "Next" : "This"} week is planned already, so plan it again to use that.`}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {changes ? (
          <>
            <button
              disabled={busy}
              onClick={() => answer(newHours)}
              className="button button-primary"
            >
              {newHours > hours ? "Up" : "Down"} to {asHours(newHours)}
            </button>
            <button
              disabled={busy}
              onClick={() => answer(hours)}
              className="button"
            >
              Keep {asHours(hours)}
            </button>
          </>
        ) : (
          <button
            disabled={busy}
            onClick={() => answer(hours)}
            className="button"
          >
            Got it
          </button>
        )}
      </div>
    </section>
  );
}
