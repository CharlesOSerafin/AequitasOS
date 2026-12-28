"use client";

import { useId, useState } from "react";
import { useAppData } from "@/components/AppData";
import {
  describeSets,
  exerciseNames,
  fromKg,
  groupSets,
  knownName,
  lastTime,
  toKg,
} from "@/lib/lifting";
import { formatDate } from "@/lib/training";
import type { LiftingSet, Preferences } from "@/lib/types";

// What's in the form. Ids only tell rows apart while editing.
type SetDraft = { id: string; reps: string; weight_kg: number | null };
export type ExerciseDraft = { id: string; exercise: string; sets: SetDraft[] };

// crypto.randomUUID needs HTTPS, which the app doesn't have on home Wi-Fi.
const newId = () => Math.random().toString(36).slice(2);

const blankSet = (): SetDraft => ({ id: newId(), reps: "", weight_kg: null });

const toSetDrafts = (sets: { reps: number; weight_kg: number | null }[]) =>
  sets.map(({ reps, weight_kg }) => ({
    id: newId(),
    reps: String(reps),
    weight_kg,
  }));

export function toDrafts(sets: LiftingSet[]): ExerciseDraft[] {
  return groupSets(sets).map(({ exercise, sets }) => ({
    id: newId(),
    exercise,
    sets: toSetDrafts(sets),
  }));
}

export function fromDrafts(exercises: ExerciseDraft[]): LiftingSet[] {
  return exercises.flatMap(({ exercise, sets }) =>
    sets.map(({ reps, weight_kg }) => ({
      exercise,
      reps: Number(reps),
      weight_kg,
    }))
  );
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title="Remove"
      className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-track hover:text-foreground"
    >
      <svg
        viewBox="0 0 24 24"
        className="size-5"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        aria-hidden="true"
      >
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </button>
  );
}

const weightText = (kg: number | null, unit: Preferences["weight_unit"]) =>
  kg ? String(fromKg(kg, unit)) : "";

// A weight typed in the user's unit and passed on in kilograms. The exact
// kilograms are kept until the user types, so saving again doesn't round them.
function WeightInput({
  label,
  kg,
  onChange,
}: {
  label: string;
  kg: number | null;
  onChange: (kg: number | null) => void;
}) {
  const unit = useAppData().preferences.weight_unit;
  const [shown, setShown] = useState({ kg, text: weightText(kg, unit) });

  // Something else filled it in.
  if (shown.kg !== kg) setShown({ kg, text: weightText(kg, unit) });

  return (
    <input
      className="field"
      type="number"
      inputMode="decimal"
      min="0"
      step="any"
      placeholder="Body"
      aria-label={label}
      value={shown.text}
      onChange={(e) => {
        const text = e.target.value;
        // Nothing, or 0, means body weight.
        const typed = toKg(Number(text), unit) || null;
        setShown({ kg: typed, text });
        onChange(typed);
      }}
    />
  );
}

function ExerciseEditor({
  value,
  names,
  day,
  workoutId,
  onChange,
  onRemove,
}: {
  value: ExerciseDraft;
  names: string;
  day: string;
  workoutId?: number;
  onChange: (value: ExerciseDraft) => void;
  onRemove: () => void;
}) {
  const { workouts, preferences } = useAppData();
  const unit = preferences.weight_unit;
  const { exercise, sets } = value;
  const name = exercise.trim() || "new exercise";
  const previous = lastTime(workouts, exercise, day, workoutId);
  const untouched = sets.every((set) => !set.reps && !set.weight_kg);

  const changeSet = (id: string, change: Partial<SetDraft>) =>
    onChange({
      ...value,
      sets: sets.map((set) => (set.id === id ? { ...set, ...change } : set)),
    });

  return (
    <li className="space-y-2 rounded-lg border border-line p-3">
      <div className="flex items-end gap-1">
        <label className="field-label flex-1">
          <span>Exercise</span>
          <input
            className="field"
            type="text"
            list={names}
            required
            // Something other than spaces.
            pattern=".*\S.*"
            maxLength={80}
            autoComplete="off"
            enterKeyHint="next"
            value={exercise}
            onChange={(e) => onChange({ ...value, exercise: e.target.value })}
            onBlur={() =>
              onChange({ ...value, exercise: knownName(workouts, exercise) })
            }
            // Enter would save the whole workout.
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
          />
        </label>
        <RemoveButton label={`Remove ${name}`} onClick={onRemove} />
      </div>

      {previous && (
        <div className="flex items-center justify-between gap-2 text-sm text-muted">
          <p className="min-w-0">
            {formatDate(previous.day)}: {describeSets(previous.sets, unit)}
          </p>
          {untouched && (
            <button
              type="button"
              className="button button-quiet shrink-0 text-primary"
              onClick={() =>
                onChange({ ...value, sets: toSetDrafts(previous.sets) })
              }
            >
              Use again
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-[1.25rem_minmax(0,1fr)_minmax(0,1fr)_2.75rem] items-center gap-x-2 gap-y-2">
        <span className="text-sm font-medium">Set</span>
        <span className="pl-2 text-sm font-medium">Reps</span>
        <span className="text-sm font-medium">Weight ({unit})</span>
        <span />
        {sets.map((set, index) => (
          <div key={set.id} className="contents">
            <span className="text-center font-bold tabular-nums">
              {index + 1}
            </span>
            <input
              className="field"
              type="number"
              inputMode="numeric"
              min="1"
              max="1000"
              step="1"
              required
              aria-label={`Reps, set ${index + 1} of ${name}`}
              value={set.reps}
              onChange={(e) => changeSet(set.id, { reps: e.target.value })}
            />
            <WeightInput
              label={`Weight in ${unit}, set ${index + 1} of ${name}`}
              kg={set.weight_kg}
              onChange={(weight_kg) => changeSet(set.id, { weight_kg })}
            />
            {sets.length > 1 ? (
              <RemoveButton
                label={`Remove set ${index + 1} of ${name}`}
                onClick={() =>
                  onChange({ ...value, sets: sets.filter((s) => s !== set) })
                }
              />
            ) : (
              <span />
            )}
          </div>
        ))}
      </div>

      {/* The next set is usually the same as this one. */}
      <button
        type="button"
        className="button w-full"
        onClick={() =>
          onChange({
            ...value,
            sets: [...sets, { ...sets[sets.length - 1], id: newId() }],
          })
        }
      >
        Add set
      </button>
    </li>
  );
}

// The exercises of a lifting workout, with their sets.
export default function SetsEditor({
  exercises,
  day,
  workoutId,
  onChange,
}: {
  exercises: ExerciseDraft[];
  // The day of the workout, to look up the time before it.
  day: string;
  workoutId?: number;
  onChange: (exercises: ExerciseDraft[]) => void;
}) {
  const { workouts } = useAppData();
  const names = useId();

  return (
    <div className="col-span-6 space-y-3">
      <datalist id={names}>
        {exerciseNames(workouts).map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>

      {exercises.length > 0 && (
        <ul className="space-y-3">
          {exercises.map((exercise) => (
            <ExerciseEditor
              key={exercise.id}
              value={exercise}
              names={names}
              day={day}
              workoutId={workoutId}
              onChange={(changed) =>
                onChange(
                  exercises.map((e) => (e.id === changed.id ? changed : e))
                )
              }
              onRemove={() =>
                onChange(exercises.filter((e) => e.id !== exercise.id))
              }
            />
          ))}
        </ul>
      )}

      <button
        type="button"
        className="button w-full text-primary"
        onClick={() =>
          onChange([
            ...exercises,
            { id: newId(), exercise: "", sets: [blankSet()] },
          ])
        }
      >
        Add exercise
      </button>
    </div>
  );
}
