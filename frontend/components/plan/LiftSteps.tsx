"use client";

import { useState } from "react";
import { useAppData } from "@/components/AppData";
import type { Plans } from "@/components/plan/usePlans";
import { answerLiftStep } from "@/lib/api";
import { formatWeight } from "@/lib/lifting";
import type { LiftStep, PlanWeek } from "@/lib/types";

// Changes in weight after the last lift. Nothing changes without a yes.
export default function LiftSteps({
  plan,
  plans,
}: {
  plan: PlanWeek;
  plans: Plans;
}) {
  const { today, preferences } = useAppData();
  const [busy, setBusy] = useState(false);
  // A plan kept on this device from before there were steps has none.
  if (!plan.lift_steps?.length) return null;

  const weight = (kg: number) => formatWeight(kg, preferences.weight_unit);

  async function answer(step: LiftStep, accept: boolean) {
    setBusy(true);
    await plans.run(() => answerLiftStep(step, accept, today));
    setBusy(false);
  }

  return (
    <section className="card card-wide space-y-1 p-4">
      <h2 className="font-semibold">Weights for next time</h2>
      <ul className="divide-y divide-line">
        {plan.lift_steps.map((step) => (
          <li
            key={step.exercise}
            className="flex items-center justify-between gap-3 py-3 last:pb-0"
          >
            <div className="min-w-0">
              <p className="font-semibold">{step.exercise}</p>
              <p className="text-sm text-muted">
                {step.direction === "up"
                  ? `Every rep done at ${weight(step.from_kg)}`
                  : `Missed reps twice at ${weight(step.from_kg)}`}
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <button
                disabled={busy}
                aria-label={`Keep ${step.exercise} at ${weight(step.from_kg)}`}
                onClick={() => answer(step, false)}
                className="button button-quiet px-3"
              >
                Stay
              </button>
              <button
                disabled={busy}
                aria-label={`Change ${step.exercise} to ${weight(step.to_kg)}`}
                onClick={() => answer(step, true)}
                className="button px-3 tabular-nums"
              >
                {step.direction === "up" ? "Up" : "Down"} to {weight(step.to_kg)}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
