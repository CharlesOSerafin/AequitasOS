"use client";

import { useState } from "react";
import { useAppData } from "@/components/AppData";
import PlannedForm from "@/components/plan/PlannedForm";
import SessionList from "@/components/plan/SessionList";
import TroubleForm from "@/components/plan/TroubleForm";
import type { Plans } from "@/components/plan/usePlans";
import {
  pickSession,
  pickVersion,
  planWeek, restorePlanned,
  stepPlanned,
} from "@/lib/api";
import type { PlannedWorkout } from "@/lib/types";

// Trades a planned workout for an easier or harder one, opens it for editing
// and puts the first suggestion back.
export default function PlannedChanges({
  workout,
  week,
  plans,
}: {
  workout: PlannedWorkout;
  week: string;
  plans: Plans;
}) {
  const [editing, setEditing] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);

  async function change(action: () => Promise<PlannedWorkout>) {
    setBusy(true);
    await plans.change(workout, week, action);
    setBusy(false);
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2 sm:max-w-md">
        {(["easier", "harder"] as const).map((direction) => (
          <button
            key={direction}
            disabled={
              busy ||
              editing ||
              !(direction === "easier" ? workout.can_ease : workout.can_harden)
            }
            onClick={() => change(() => stepPlanned(workout.id, direction))}
            className="button px-2"
          >
            {direction === "easier" ? "Easier" : "Harder"}
          </button>
        ))}
        <button
          disabled={busy}
          onClick={() => setEditing(!editing)}
          aria-expanded={editing}
          className="button px-2"
        >
          Edit
        </button>
      </div>
      {/* Below the buttons, so that they stay under a thumb that taps again. */}
      {workout.warning && (
        <p role="status" className="text-sm font-semibold">
          {workout.warning}
        </p>
      )}
      {!editing && (
        // Links are taller than they look, so a second row needs room.
        <div className="flex flex-wrap gap-x-5 gap-y-6 empty:hidden">
          {workout.changed && (
            <button
              disabled={busy}
              onClick={() => change(() => restorePlanned(workout.id))}
              className="link"
            >
              Put it back
            </button>
          )}
          {workout.has_short && !workout.paused && (
            <button
              disabled={busy}
              onClick={() => change(() => pickVersion(workout.id, "short"))}
              className="link"
            >
              Short on time
            </button>
          )}
          {workout.workout_type === "rowing" && !workout.paused && (
            <button
              disabled={busy}
              onClick={() => {
                setPicking(!picking);
                setStopping(false);
              }}
              aria-expanded={picking}
              className="link"
            >
              Hard rows
            </button>
          )}
          {workout.workout_type !== "off" && !workout.paused && (
            <button
              onClick={() => {
                setStopping(!stopping);
                setPicking(false);
              }}
              aria-expanded={stopping}
              className="link"
            >
              Pain or sick
            </button>
          )}
        </div>
      )}
      {picking && !editing && (
        <SessionList
          current={workout.slot}
          busy={busy}
          onPick={async (slot) => {
            await change(() => pickSession(workout.id, slot));
            setPicking(false);
          }}
        />
      )}
      {stopping && !editing && (
        <TroubleForm
          type={workout.workout_type}
          plans={plans}
          onDone={() => setStopping(false)}
        />
      )}
      {editing && (
        <PlannedForm
          workout={workout}
          week={week}
          plans={plans}
          onDone={() => setEditing(false)}
        />
      )}
    </div>
  );
}

// After a change that matters to the days after it.
export function AdjustOffer({ week, plans }: { week: string; plans: Plans }) {
  const { today, notify } = useAppData();
  const [busy, setBusy] = useState(false);
  if (plans.offer !== week) return null;

  return (
    <div role="group" aria-label="Rest of the week" className="space-y-3">
      <p className="text-sm">
        <span className="font-semibold">Adjust the rest of the week?</span>{" "}
        <span className="text-muted">
          Your own changes stay. The other days are planned again to fit.
        </span>
      </p>
      <div className="flex gap-2">
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const done = await plans.run(() =>
              planWeek(week, { today, focus: null, answer: false, adjust: true })
            );
            setBusy(false);
            if (!done) return;
            plans.dismissOffer();
            notify("Week adjusted");
          }}
          className="button button-primary"
        >
          {busy ? "Adjusting…" : "Adjust it"}
        </button>
        <button disabled={busy} onClick={plans.dismissOffer} className="button">
          Leave it
        </button>
      </div>
    </div>
  );
}
