"use client";

import { useState } from "react";
import { useAppData } from "@/components/AppData";
import { readSchedule } from "@/lib/schedule";
import { formatDate } from "@/lib/training";
import type { TeamSessionInput } from "@/lib/types";

const EXAMPLE = `Jan 5, 6:00 AM, rowing, 90 min, easy, Steady state
Jan 6, lifting, 45 min
Jan 7, off`;

// Adds many sessions at once from pasted text, after showing how each line
// was read.
export default function ScheduleForm({
  onAdd,
}: {
  // Resolves to how many were new, or null if it failed.
  onAdd: (sessions: TeamSessionInput[]) => Promise<number | null>;
}) {
  const { today } = useAppData();
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState("");

  const lines = readSchedule(text, today);
  const sessions = lines.flatMap((line) => line.session ?? []);
  const problems = lines.filter((line) => line.problem);

  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        const added = await onAdd(sessions);
        setSaving(false);
        if (added === null) return;
        setText("");
        const known = sessions.length - added;
        setDone(
          `Added ${added}.${known ? ` ${known} ${known === 1 ? "was" : "were"} already there.` : ""}`
        );
      }}
    >
      <label className="field-label">
        <span>One session on each line, with the date first</span>
        <textarea
          className="field min-h-32"
          placeholder={EXAMPLE}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setDone("");
          }}
        />
      </label>

      {sessions.length > 0 && (
        <ul className="max-h-60 divide-y divide-line overflow-y-auto text-sm">
          {sessions.map((session, index) => (
            <li key={index} className="py-1.5 break-words">
              <span className="font-semibold">
                {formatDate(session.session_date)}
              </span>{" "}
              {[
                session.workout_type === "off" ? "day off" : session.workout_type,
                session.minutes && `${session.minutes} min`,
                session.rpe && `RPE ${session.rpe}`,
                session.title,
                session.is_own && "set by you",
              ]
                .filter(Boolean)
                .join(", ")}
            </li>
          ))}
        </ul>
      )}
      {problems.map((line, index) => (
        <p key={index} className="text-sm break-words text-danger">
          “{line.text}”: {line.problem}.
        </p>
      ))}

      <button
        disabled={saving || sessions.length === 0 || problems.length > 0}
        className="button button-primary w-full"
      >
        {saving
          ? "Adding…"
          : sessions.length > 0
            ? `Add ${sessions.length} to calendar`
            : "Add to calendar"}
      </button>
      {done && (
        <p role="status" className="text-success">
          {done}
        </p>
      )}
      <p className="text-sm text-muted">
        Types are rowing, running, biking, lifting, recovery and off. Length,
        effort (easy, medium, hard, test or RPE 6) and a description are
        optional. Add “me” for a workout you set yourself.
      </p>
    </form>
  );
}
