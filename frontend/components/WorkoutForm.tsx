"use client";

import { useEffect, useState } from "react";
import { useAppData } from "@/components/AppData";
import DistanceField from "@/components/DistanceField";
import SetsEditor, { fromDrafts, toDrafts } from "@/components/SetsEditor";
import { loadDraft, saveDraft } from "@/lib/draft";
import { toDateString } from "@/lib/training";
import { unitFor } from "@/lib/units";
import {
  DISTANCE_TYPES,
  WORKOUT_TYPES,
  type Workout,
  type WorkoutInput,
} from "@/lib/types";

// Used both to log a new workout and, when `workout` is given, to edit one.
export default function WorkoutForm({
  workout,
  today,
  start,
  offerConcept2 = false,
  onSave,
  onCancel,
  onDelete,
}: {
  workout?: Workout;
  today: string;
  // Fills in a new workout. A lift that isn't saved yet comes first.
  start?: { type: string; minutes: number | null; meters: number | null };
  // Whether to offer sending a new row to Concept2.
  offerConcept2?: boolean;
  onSave: (data: WorkoutInput) => Promise<boolean>;
  onCancel?: () => void;
  onDelete?: () => void;
}) {
  const { user, preferences } = useAppData();
  const draftOwner = workout ? null : user?.email;
  const [draft] = useState(() => (draftOwner ? loadDraft(draftOwner) : null));
  const [type, setType] = useState(
    workout?.workout_type ?? (draft ? "lifting" : (start?.type ?? "rowing"))
  );
  // Empty means today for a new workout, or the saved date for an edit.
  const [date, setDate] = useState(workout?.workout_date ?? draft?.date ?? "");
  const [duration, setDuration] = useState(
    workout ? String(workout.duration_minutes) : (draft ? draft.duration : String(start?.minutes ?? ""))
  );
  const [meters, setMeters] = useState(
    workout?.distance_meters || (!draft && start?.meters) || null
  );
  const unit = unitFor(type, preferences);
  const [rpe, setRpe] = useState(
    workout?.intensity_rpe ? String(workout.intensity_rpe) : (draft?.rpe ?? "")
  );
  const [notes, setNotes] = useState(workout?.notes ?? draft?.notes ?? "");
  const [exercises, setExercises] = useState(() =>
    workout ? toDrafts(workout.sets) : (draft?.exercises ?? [])
  );
  const [sendToConcept2, setSendToConcept2] = useState(true);
  const [saving, setSaving] = useState(false);

  const canSend =
    offerConcept2 && !workout && type === "rowing" && (meters ?? 0) > 0;

  const lifting = type === "lifting";
  // Lifting has no distance, but one that's already there stays editable.
  const needsDistance = DISTANCE_TYPES.includes(type);
  const showDistance = !lifting || meters !== null;

  useEffect(() => {
    if (!draftOwner) return;
    saveDraft(
      draftOwner,
      lifting && exercises.length > 0
        ? { date, duration, rpe, notes, exercises }
        : null
    );
  }, [draftOwner, lifting, date, duration, rpe, notes, exercises]);

  // Keep a type that isn't in the list, so editing doesn't change it.
  const types = WORKOUT_TYPES.includes(type)
    ? WORKOUT_TYPES
    : [type, ...WORKOUT_TYPES];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);

    const saved = await onSave({
      workout_type: type,
      duration_minutes: Number(duration),
      distance_meters: meters ?? undefined,
      intensity_rpe: rpe ? Number(rpe) : undefined,
      notes: notes || undefined,
      workout_date:
        date || workout?.workout_date || toDateString(new Date()),
      send_to_concept2: canSend && sendToConcept2,
      sets: lifting ? fromDrafts(exercises) : [],
    });

    // Here too, in case the page was left while saving.
    if (saved && draftOwner) saveDraft(draftOwner, null);
    setSaving(false);

    if (saved && !workout) {
      setDate("");
      setDuration("");
      setMeters(null);
      setRpe("");
      setNotes("");
      setExercises([]);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="grid grid-cols-6 gap-3">
      <label className="field-label col-span-3">
        <span>Type</span>
        <select
          className="field capitalize"
          value={type}
          onChange={(e) => setType(e.target.value)}
        >
          {types.map((name) => (
            <option key={name} value={name}>
              {name[0].toUpperCase() + name.slice(1)}
            </option>
          ))}
        </select>
      </label>

      <label className="field-label col-span-3">
        <span>Date</span>
        <input
          className="field"
          type="date"
          max={today || undefined}
          value={date || workout?.workout_date || today}
          onChange={(e) => setDate(e.target.value)}
        />
      </label>

      {lifting && (
        <SetsEditor
          exercises={exercises}
          day={date || today}
          workoutId={workout?.id}
          onChange={(changed) => {
            // A workout that runs past midnight keeps the day it started.
            if (!date) setDate(toDateString(new Date()));
            setExercises(changed);
          }}
        />
      )}

      <label
        className={`field-label ${showDistance ? "col-span-2" : "col-span-3"}`}
      >
        <span>Minutes</span>
        <input
          className="field"
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          required
          value={duration}
          onChange={(e) => setDuration(e.target.value)}
        />
      </label>

      {showDistance && (
        <DistanceField
          className="col-span-2"
          label={`Distance (${unit})`}
          required={needsDistance}
          placeholder={needsDistance ? undefined : "Optional"}
          unit={unit}
          meters={meters}
          onChange={setMeters}
        />
      )}

      <label
        className={`field-label ${showDistance ? "col-span-2" : "col-span-3"}`}
      >
        <span>RPE, 1–10</span>
        <input
          className="field"
          type="number"
          inputMode="decimal"
          min="1"
          max="10"
          step="any"
          value={rpe}
          placeholder={
            workout?.estimated_rpe
              ? `Est. ${workout.estimated_rpe}`
              : user?.fitness_level
                ? "Auto"
                : "Optional"
          }
          onChange={(e) => setRpe(e.target.value)}
        />
      </label>

      <label className="field-label col-span-6">
        <span>Notes</span>
        <textarea
          className="field"
          rows={notes.length > 40 ? 3 : 1}
          placeholder="Optional"
          maxLength={1000}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </label>

      {canSend && (
        <label className="flex min-h-11 items-start gap-3 col-span-6">
          <input
            type="checkbox"
            className="mt-0.5 size-5 shrink-0"
            checked={sendToConcept2}
            onChange={(e) => setSendToConcept2(e.target.checked)}
          />
          <span>
            Send to Concept2 as a RowErg row
            <span className="block text-sm text-muted">
              It goes after a day, unless ErgData gets there first. Untick this
              for rows on the water.
            </span>
          </span>
        </label>
      )}

      <div className="flex gap-3 col-span-6">
        <button disabled={saving} className="button button-primary flex-1">
          {saving ? "Saving…" : workout ? "Save" : "Save workout"}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="button">
            Cancel
          </button>
        )}
        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            className="button button-quiet button-danger"
          >
            Delete
          </button>
        )}
      </div>
    </form>
  );
}
