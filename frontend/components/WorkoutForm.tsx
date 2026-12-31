"use client";

import { useEffect, useState } from "react";
import { useAppData } from "@/components/AppData";
import DeleteButton from "@/components/DeleteButton";
import DistanceField from "@/components/DistanceField";
import EstimateNote from "@/components/EstimateNote";
import SetsEditor, { fromDrafts, toDrafts } from "@/components/SetsEditor";
import { findDoubt, type Doubt } from "@/lib/check";
import { loadDraft, saveDraft } from "@/lib/draft";
import { toDateString } from "@/lib/training";
import { formatDistance, unitFor } from "@/lib/units";
import {
  DISTANCE_TYPES,
  WORKOUT_TYPES,
  type LiftingSet,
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
  // Fills in a new workout. One that isn't saved yet comes first.
  start?: {
    type: string;
    minutes: number | null;
    meters: number | null;
    sets: LiftingSet[];
  };
  // Whether to offer sending a new row to Concept2.
  offerConcept2?: boolean;
  onSave: (data: WorkoutInput) => Promise<boolean>;
  onCancel?: () => void;
  onDelete?: () => void;
}) {
  const { user, preferences, workouts } = useAppData();
  const draftOwner = workout ? null : user?.email;
  const [draft, setDraft] = useState(() =>
    draftOwner ? loadDraft(draftOwner) : null
  );
  const [type, setType] = useState(
    workout?.workout_type ??
      (draft ? (draft.type ?? "lifting") : (start?.type ?? "rowing"))
  );
  // Empty means today for a new workout, or the saved date for an edit.
  const [date, setDate] = useState(workout?.workout_date ?? draft?.date ?? "");
  const [duration, setDuration] = useState(
    workout
      ? String(workout.duration_minutes)
      : draft
        ? draft.duration
        : String(start?.minutes ?? "")
  );
  const [meters, setMeters] = useState(
    workout?.distance_meters || (draft ? draft.meters : start?.meters) || null
  );
  const unit = unitFor(type, preferences);
  const [rpe, setRpe] = useState(
    workout?.intensity_rpe ? String(workout.intensity_rpe) : (draft?.rpe ?? "")
  );
  const [notes, setNotes] = useState(workout?.notes ?? draft?.notes ?? "");
  const [exercises, setExercises] = useState(() =>
    workout ? toDrafts(workout.sets) : (draft?.exercises ?? toDrafts(start?.sets ?? []))
  );
  const [sendToConcept2, setSendToConcept2] = useState(true);
  const [saving, setSaving] = useState(false);
  // Whether anything was typed. Only then is there something to keep.
  const [touched, setTouched] = useState(draft !== null);
  const [doubt, setDoubt] = useState<Doubt | null>(null);
  const [failed, setFailed] = useState(false);

  const canSend =
    offerConcept2 && !workout && type === "rowing" && (meters ?? 0) > 0;

  const lifting = type === "lifting";
  // Lifting has no distance, but one that's already there stays editable.
  const needsDistance = DISTANCE_TYPES.includes(type);
  const showDistance = !lifting || meters !== null;
  const empty =
    !duration && !meters && !rpe && !notes && exercises.length === 0;

  useEffect(() => {
    if (!draftOwner || !touched) return;
    saveDraft(
      draftOwner,
      empty ? null : { type, date, duration, meters, rpe, notes, exercises }
    );
  }, [
    draftOwner,
    touched,
    empty,
    type,
    date,
    duration,
    meters,
    rpe,
    notes,
    exercises,
  ]);

  // Goes with everything that's typed.
  function touch() {
    setTouched(true);
    setDoubt(null);
    setFailed(false);
    // A workout that runs past midnight, or is saved the next morning, keeps
    // the day it started.
    if (!workout && !date) setDate(toDateString(new Date()));
  }

  function startOver(from?: typeof start) {
    if (draftOwner) saveDraft(draftOwner, null);
    setDraft(null);
    setTouched(false);
    setDoubt(null);
    setFailed(false);
    setType(from?.type ?? type);
    setDate("");
    setDuration(String(from?.minutes ?? ""));
    setMeters(from?.meters ?? null);
    setRpe("");
    setNotes("");
    setExercises(toDrafts(from?.sets ?? []));
  }

  // Keep a type that isn't in the list, so editing doesn't change it.
  const types = WORKOUT_TYPES.includes(type)
    ? WORKOUT_TYPES
    : [type, ...WORKOUT_TYPES];

  // `fixed` is the distance that was meant, and `sure` skips the questions.
  async function save({ fixed, sure }: { fixed?: number; sure?: boolean } = {}) {
    const data: WorkoutInput = {
      workout_type: type,
      duration_minutes: Number(duration),
      distance_meters: fixed ?? meters ?? undefined,
      intensity_rpe: rpe ? Number(rpe) : undefined,
      notes: notes || undefined,
      workout_date:
        date || workout?.workout_date || toDateString(new Date()),
      send_to_concept2: canSend && sendToConcept2,
      sets: lifting ? fromDrafts(exercises) : [],
    };

    const others = workouts.filter((w) => w.id !== workout?.id);
    const found = sure ? null : findDoubt(data, others, !workout, preferences);
    setDoubt(found);
    if (found) return;

    if (fixed) setMeters(fixed);
    setSaving(true);
    setFailed(false);
    const saved = await onSave(data);
    // Here too, in case the page was left while saving.
    if (saved && draftOwner) saveDraft(draftOwner, null);
    setSaving(false);
    setFailed(!saved);

    if (saved && !workout) startOver();
  }

  const syncedFrom = [
    workout?.concept2_status === "imported" && "Concept2",
    workout?.garmin_status === "imported" && "Garmin",
  ].filter(Boolean);
  const deleteQuestion = `Delete this workout?${
    syncedFrom.length
      ? ` It came from ${syncedFrom.join(" and ")} and won't sync here again.`
      : ""
  }`;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="grid grid-cols-6 gap-3"
    >
      {draft && (
        <p className="col-span-6 flex flex-wrap items-center justify-between gap-x-3 text-sm">
          This one isn&apos;t saved yet.
          <button
            type="button"
            onClick={() => startOver(start)}
            className="-my-2 min-h-11 cursor-pointer font-semibold text-primary"
          >
            {start ? "Use the suggestion instead" : "Clear it"}
          </button>
        </p>
      )}

      <label className="field-label col-span-3">
        <span>Type</span>
        <select
          className="field capitalize"
          value={type}
          onChange={(e) => {
            touch();
            setType(e.target.value);
          }}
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
          onChange={(e) => {
            touch();
            setDate(e.target.value);
          }}
        />
      </label>

      {lifting && (
        <SetsEditor
          exercises={exercises}
          day={date || today}
          workoutId={workout?.id}
          onChange={(changed) => {
            touch();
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
          onChange={(e) => {
            touch();
            setDuration(e.target.value);
          }}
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
          onChange={(changed) => {
            touch();
            setMeters(changed);
          }}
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
          onChange={(e) => {
            touch();
            setRpe(e.target.value);
          }}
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
          onChange={(e) => {
            touch();
            setNotes(e.target.value);
          }}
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

      {workout && (
        <div className="col-span-6 empty:hidden">
          <EstimateNote workout={workout} />
        </div>
      )}

      {doubt && (
        <div role="alert" className="col-span-6 space-y-3 border-t border-line pt-3">
          <p className="font-semibold">{doubt.text}</p>
          <div className="flex flex-wrap gap-3">
            {doubt.meters && (
              <button
                type="button"
                onClick={() => save({ fixed: doubt.meters })}
                className="button button-primary"
              >
                Save as {formatDistance(doubt.meters, unit)}
              </button>
            )}
            <button
              type="button"
              onClick={() => save({ sure: true })}
              className="button"
            >
              Save anyway
            </button>
          </div>
        </div>
      )}

      {failed && !workout && (
        <p className="col-span-6 text-sm font-semibold">
          Not saved yet. What you typed is kept on this device, so you can try
          again later.
        </p>
      )}

      <div className="flex flex-wrap gap-3 col-span-6">
        {!doubt && (
          <button disabled={saving} className="button button-primary flex-1">
            {saving ? "Saving…" : workout ? "Save" : "Save workout"}
          </button>
        )}
        {onCancel && (
          <button type="button" onClick={onCancel} className="button">
            Cancel
          </button>
        )}
        {onDelete && (
          <DeleteButton question={deleteQuestion} onDelete={onDelete} />
        )}
      </div>
    </form>
  );
}
