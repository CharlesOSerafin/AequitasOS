"use client";

import { useState } from "react";
import { useAppData } from "@/components/AppData";
import DistanceField from "@/components/DistanceField";
import { formatTime, readTime, unitFor } from "@/lib/units";
import type { PlanEvent, PlanEventInput } from "@/lib/types";

const PRIORITY_NOTES = {
  main: "Changes the training before and after it, with a lighter two weeks up to the day.",
  secondary: "Gets three lighter days before it.",
  fun: "Changes nothing but its own day.",
};

// Adds a race or event, or changes the one given.
export default function EventForm({
  event,
  day,
  onSave,
  onCancel,
  onDelete,
}: {
  event?: PlanEvent;
  // The day a new one starts out on.
  day: string;
  onSave: (data: PlanEventInput) => Promise<boolean>;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const { preferences } = useAppData();
  const [title, setTitle] = useState(event?.title ?? "");
  const [date, setDate] = useState(event?.event_date ?? day);
  const [sport, setSport] = useState(event?.sport ?? "rowing");
  const [meters, setMeters] = useState(event?.distance_meters ?? null);
  const [time, setTime] = useState(
    event?.target_minutes ? formatTime(event.target_minutes) : ""
  );
  const [priority, setPriority] = useState(event?.priority ?? "main");
  const [saving, setSaving] = useState(false);
  const unit = unitFor(sport, preferences);
  const badTime = time.trim() !== "" && readTime(time) === null;

  return (
    <form
      className="grid grid-cols-2 gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (badTime) return;
        setSaving(true);
        await onSave({
          event_date: date,
          title,
          sport,
          distance_meters: meters || null,
          target_minutes: readTime(time),
          priority,
        });
        setSaving(false);
      }}
    >
      <label className="field-label col-span-2">
        <span>Name</span>
        <input
          className="field"
          required
          maxLength={100}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label className="field-label">
        <span>Sport</span>
        <select
          className="field"
          value={sport}
          onChange={(e) => setSport(e.target.value)}
        >
          <option value="rowing">Rowing</option>
          <option value="running">Running</option>
          <option value="biking">Biking</option>
        </select>
      </label>
      <label className="field-label">
        <span>Date</span>
        <input
          className="field"
          type="date"
          required
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
      </label>
      <DistanceField
        label={`Distance (${unit})`}
        unit={unit}
        meters={meters}
        onChange={setMeters}
        placeholder="Optional"
      />
      <label className="field-label">
        <span>Goal time</span>
        <input
          className="field"
          placeholder="m:ss or h:mm:ss"
          aria-invalid={badTime}
          value={time}
          onChange={(e) => setTime(e.target.value)}
        />
      </label>
      {badTime && (
        <p className="col-span-2 text-sm text-danger">
          Write the time as 7:30, or 1:45:00 with hours.
        </p>
      )}
      <label className="field-label col-span-2">
        <span>How much it matters</span>
        <select
          className="field"
          value={priority}
          onChange={(e) =>
            setPriority(e.target.value as PlanEventInput["priority"])
          }
        >
          <option value="main">Main event</option>
          <option value="secondary">Smaller event</option>
          <option value="fun">For fun</option>
        </select>
      </label>
      <p className="col-span-2 text-sm text-muted">{PRIORITY_NOTES[priority]}</p>

      <div className="col-span-2 flex gap-3">
        <button
          disabled={saving || badTime}
          className="button button-primary flex-1"
        >
          {saving ? "Saving…" : event ? "Save" : "Add event"}
        </button>
        <button type="button" onClick={onCancel} className="button">
          Cancel
        </button>
        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            className="button button-quiet button-danger"
          >
            Remove
          </button>
        )}
      </div>
    </form>
  );
}
