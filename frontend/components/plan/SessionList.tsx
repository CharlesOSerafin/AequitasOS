"use client";

import { useEffect, useState } from "react";
import { errorMessage } from "@/components/AppData";
import { getSessions } from "@/lib/api";
import { formatDuration } from "@/lib/units";
import type { RowSession } from "@/lib/types";

// The hard rows to do instead, easier ones first.
export default function SessionList({
  current,
  busy,
  onPick,
}: {
  // The kind of session it is now.
  current: string;
  busy: boolean;
  onPick: (slot: string) => void;
}) {
  const [sessions, setSessions] = useState<RowSession[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let here = true;
    getSessions()
      .then((found) => here && setSessions(found))
      .catch((err) => here && setError(errorMessage(err)));
    return () => {
      here = false;
    };
  }, []);

  if (error) {
    return (
      <p role="alert" className="text-sm text-danger">
        {error}
      </p>
    );
  }

  return (
    <ul
      aria-label="Hard rows"
      className="divide-y divide-line border-y border-line"
    >
      {sessions
        .filter(({ slot }) => slot !== current)
        .map(({ slot, title, detail, minutes, rpe }) => (
          <li key={slot}>
            <button
              disabled={busy}
              onClick={() => onPick(slot)}
              className="w-full cursor-pointer py-3 text-left hover:bg-track"
            >
              <span className="flex items-baseline justify-between gap-3">
                <span className="font-semibold">{title}</span>
                <span className="shrink-0 text-sm text-muted tabular-nums">
                  {formatDuration(minutes)} · RPE {rpe}
                </span>
              </span>
              <span className="block text-sm text-muted">{detail}</span>
            </button>
          </li>
        ))}
    </ul>
  );
}
