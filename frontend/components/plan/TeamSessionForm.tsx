"use client";

import { useState } from "react";
import DeleteButton from "@/components/DeleteButton";
import type { TeamSession, TeamSessionInput } from "@/lib/types";

const TYPES = [
  ["rowing", "Rowing"],
  ["running", "Running"],
  ["biking", "Biking"],
  ["lifting", "Lifting"],
  ["recovery", "Recovery"],
  ["off", "Day off"],
];

const EFFORTS = [
  ["", "Not sure"],
  ["3", "Easy"],
  ["5", "Medium"],
  ["7", "Hard"],
  ["9", "Test or race"],
];

// Adds a practice, or changes the one given.
export default function TeamSessionForm({
  session,
  day,
  onSave,
  onCancel,
  onDelete,
}: {
  session?: TeamSession;
  // The day a new one starts out on.
  day: string;
  onSave: (data: TeamSessionInput, weeks: number) => Promise<boolean>;
  onCancel?: () => void;
  onDelete?: () => void;
}) {
  // Null follows `day`, so that another week starts on its own Monday.
  const [typedDate, setDate] = useState<string | null>(
    session?.session_date ?? null
  );
  const [type, setType] = useState(session?.workout_type ?? "rowing");
  const [title, setTitle] = useState(session?.title ?? "");
  const [minutes, setMinutes] = useState(String(session?.minutes ?? ""));
  const [rpe, setRpe] = useState(String(session?.rpe ?? ""));
  const [start, setStart] = useState(session?.start_time ?? "");
  const [weeks, setWeeks] = useState("1");
  const [own, setOwn] = useState(session?.is_own ?? false);
  const [saving, setSaving] = useState(false);
  const off = type === "off";
  // Keeps an effort that isn't one of the choices.
  const efforts = EFFORTS.some(([value]) => value === rpe)
    ? EFFORTS
    : [...EFFORTS, [rpe, `RPE ${rpe}`]];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const saved = await onSave(
      {
        session_date: typedDate || day,
        workout_type: type,
        title: title || null,
        minutes: !off && minutes ? Number(minutes) : null,
        rpe: !off && rpe ? Number(rpe) : null,
        start_time: (!off && start) || null,
        is_own: own,
      },
      Number(weeks) || 1
    );
    if (saved && !session) {
      // Keeps the day and type, for typing in a whole schedule.
      setTitle("");
      setMinutes("");
      setRpe("");
      setWeeks("1");
    }
    setSaving(false);
  }

  return (
    <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-3">
      <label className="field-label">
        <span>Type</span>
        <select
          className="field"
          value={type}
          onChange={(e) => setType(e.target.value)}
        >
          {TYPES.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="field-label">
        <span>Date</span>
        <input
          className="field"
          type="date"
          required
          value={typedDate ?? day}
          onChange={(e) => setDate(e.target.value)}
        />
      </label>
      {!off && (
        <>
          <label className="field-label">
            <span>Starts at</span>
            <input
              className="field"
              type="time"
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <label className="field-label">
            <span>Minutes</span>
            <input
              className="field"
              type="number"
              inputMode="numeric"
              min="1"
              max="1440"
              placeholder="If you know"
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
            />
          </label>
          <label className="field-label">
            <span>Effort</span>
            <select
              className="field"
              value={rpe}
              onChange={(e) => setRpe(e.target.value)}
            >
              {efforts.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <label className="field-label">
        <span>Set by</span>
        <select
          className="field"
          value={own ? "me" : "team"}
          onChange={(e) => setOwn(e.target.value === "me")}
        >
          <option value="team">Team</option>
          <option value="me">Me</option>
        </select>
      </label>
      <label className="field-label order-last col-span-2">
        <span>What it is</span>
        <input
          className="field"
          maxLength={100}
          placeholder="Optional"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      {!session && (
        <label className="field-label">
          <span>Weeks in a row</span>
          <input
            className="field"
            type="number"
            inputMode="numeric"
            min="1"
            max="26"
            required
            value={weeks}
            onChange={(e) => setWeeks(e.target.value)}
          />
        </label>
      )}

      <div className="order-last col-span-2 flex flex-wrap gap-3">
        <button
          disabled={saving}
          className={`button flex-1 ${session ? "button-primary" : ""}`}
        >
          {saving ? "Saving…" : session ? "Save" : "Add to calendar"}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="button">
            Cancel
          </button>
        )}
        {onDelete && (
          <DeleteButton question="Delete this practice?" onDelete={onDelete} />
        )}
      </div>
    </form>
  );
}
