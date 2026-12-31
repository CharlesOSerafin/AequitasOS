"use client";

import { useState } from "react";
import { useAppData } from "@/components/AppData";
import type { Plans } from "@/components/plan/usePlans";
import { addPause } from "@/lib/api";

const SPORTS = [
  ["rowing", "Rowing"],
  ["running", "Running"],
  ["biking", "Biking"],
  ["lifting", "Lifting"],
];

// Stops one sport, or all training, until the user says it's over.
export default function TroubleForm({
  type,
  plans,
  onDone,
}: {
  // The sport that hurts, as a first guess.
  type: string;
  plans: Plans;
  onDone: () => void;
}) {
  const { today } = useAppData();
  const [reason, setReason] = useState<"pain" | "illness">("pain");
  const [sport, setSport] = useState(type);
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="space-y-3 sm:max-w-md"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const saved = await plans.run(() =>
          addPause({
            today,
            reason,
            sport: reason === "pain" && sport ? sport : null,
          })
        );
        setBusy(false);
        if (saved) onDone();
      }}
    >
      <div role="group" aria-label="What's wrong" className="grid grid-cols-2 gap-2">
        {(
          [
            ["pain", "Pain"],
            ["illness", "Sick"],
          ] as const
        ).map(([value, name]) => (
          <button
            key={value}
            type="button"
            aria-pressed={reason === value}
            onClick={() => setReason(value)}
            className="button aria-pressed:bg-primary aria-pressed:text-on-primary"
          >
            {name}
          </button>
        ))}
      </div>
      {reason === "pain" && (
        <label className="field-label">
          <span>Stop</span>
          <select
            className="field"
            value={sport}
            onChange={(e) => setSport(e.target.value)}
          >
            {SPORTS.map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
            <option value="">All training</option>
          </select>
        </label>
      )}
      <p className="text-sm text-muted">
        {reason === "pain"
          ? "Argo won't suggest it until you say you're better."
          : "Argo won't suggest anything until you say you're better."}
      </p>
      <div className="flex gap-2">
        <button disabled={busy} className="button button-primary">
          {busy ? "Pausing…" : "Pause it"}
        </button>
        <button type="button" onClick={onDone} className="button">
          Cancel
        </button>
      </div>
    </form>
  );
}
