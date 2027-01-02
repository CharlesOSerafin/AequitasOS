"use client";

import { useState } from "react";
import { useAppData } from "@/components/AppData";
import DistanceField from "@/components/DistanceField";
import SetsEditor, { fromDrafts, toDrafts } from "@/components/SetsEditor";
import type { Plans } from "@/components/plan/usePlans";
import { dropPlanned, updatePlanned, writePlanned } from "@/lib/api";
import { plannedName } from "@/lib/today";
import { addDays, formatDate } from "@/lib/training";
import { formatPace, readPace, unitFor } from "@/lib/units";
import type { PlannedWorkout } from "@/lib/types";

const SPORTS = ["rowing", "running", "biking", "lifting"];

// Changes anything about a planned workout.
export default function PlannedForm({
  workout,
  week,
  plans,
  onDone,
}: {
  workout: PlannedWorkout;
  week: string;
  plans: Plans;
  onDone: () => void;
}) {
  const { preferences } = useAppData();
  const resting = workout.workout_type === "off";
  const middle =
    workout.speed_low && workout.speed_high
      ? (workout.speed_low + workout.speed_high) / 2
      : null;

  const middleRate =
    workout.stroke_rate_low && workout.stroke_rate_high
      ? (workout.stroke_rate_low + workout.stroke_rate_high) / 2
      : null;

  const [first] = useState({
    day: workout.planned_date,
    start: workout.start_time ?? "",
    sport: resting ? "rowing" : workout.workout_type,
    name: resting ? "" : plannedName(workout),
    minutes: resting ? "" : String(workout.minutes),
    meters: workout.distance_meters,
    pace: middle ? formatPace(middle, workout.workout_type, preferences) : "",
    rate: middleRate ? String(middleRate) : "",
    rpe: resting ? "" : String(workout.rpe),
    detail: workout.detail ?? "",
  });
  const [form, setForm] = useState(first);
  const [exercises, setExercises] = useState(() => toDrafts(workout.sets));
  const [setsChanged, setSetsChanged] = useState(false);
  const [saving, setSaving] = useState(false);

  const lifting = form.sport === "lifting";
  const hasPace = form.sport === "rowing" || form.sport === "running";
  const unit = unitFor(form.sport, preferences);
  const badPace =
    hasPace &&
    form.pace.trim() !== "" &&
    readPace(form.pace, form.sport, preferences) === null;

  const change = (part: Partial<typeof form>) => setForm({ ...form, ...part });
  const text = (field: "name" | "minutes" | "pace" | "rate" | "rpe" | "detail") => ({
    className: "field",
    value: form[field],
    onChange: (
      e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
    ) => change({ [field]: e.target.value }),
  });

  function pickSport(sport: string) {
    // A distance, a pace or a name such as "Easy row" is for the sport before.
    change({
      sport,
      ...(sport === first.sport
        ? { meters: first.meters, pace: first.pace, rate: first.rate }
        : { meters: null, pace: "", rate: "" }),
      ...(form.name === first.name || !form.name
        ? { name: sport === first.sport ? first.name : "" }
        : {}),
    });
  }

  const sportOnly =
    form.sport !== first.sport &&
    !form.name &&
    !form.meters &&
    !form.pace &&
    !form.rate &&
    form.minutes === first.minutes &&
    form.rpe === first.rpe &&
    form.detail === first.detail;
  // The app works out new targets when only the sport changes.
  const canSwap =
    !resting &&
    workout.slot !== "own" &&
    workout.workout_type !== "lifting" &&
    !lifting;
  const swaps = sportOnly && canSwap;
  const rewrites =
    !swaps &&
    (setsChanged ||
      (Object.keys(first) as (keyof typeof first)[]).some(
        (field) =>
          field !== "day" && field !== "start" && form[field] !== first[field]
      ));

  async function save() {
    setSaving(true);
    const saved = await plans.change(workout, week, async () => {
      let now = workout;
      if (form.day !== first.day || form.start !== first.start || swaps) {
        now = await updatePlanned(workout.id, {
          planned_date: form.day,
          start_time: form.start || null,
          ...(swaps ? { workout_type: form.sport } : {}),
        });
      }
      if (!rewrites) return now;
      return writePlanned(workout.id, {
        workout_type: form.sport,
        title: form.name.trim(),
        minutes: Number(form.minutes),
        distance_meters: lifting ? null : form.meters,
        rpe: Number(form.rpe),
        detail: form.detail.trim() || null,
        // Without a change it keeps the exact number, and not the rounded one.
        speed: !hasPace
          ? null
          : form.pace === first.pace && form.sport === first.sport
            ? middle
            : readPace(form.pace, form.sport, preferences),
        stroke_rate:
          form.sport === "rowing" && form.rate ? Number(form.rate) : null,
        sets: lifting ? fromDrafts(exercises) : [],
      });
    });
    setSaving(false);
    if (saved) onDone();
  }

  return (
    <form
      aria-label="Edit the workout"
      onSubmit={(e) => {
        e.preventDefault();
        if (!badPace) save();
      }}
      className="grid grid-cols-6 gap-3 border-t border-line pt-4"
    >
      <label className="field-label col-span-3">
        <span>Sport</span>
        <select
          className="field capitalize"
          value={form.sport}
          onChange={(e) => pickSport(e.target.value)}
        >
          {SPORTS.map((sport) => (
            <option key={sport} value={sport}>
              {sport[0].toUpperCase() + sport.slice(1)}
            </option>
          ))}
        </select>
      </label>
      <label className="field-label col-span-3">
        <span>Day</span>
        <select
          className="field"
          value={form.day}
          onChange={(e) => change({ day: e.target.value })}
        >
          {[0, 1, 2, 3, 4, 5, 6].map((n) => {
            const day = addDays(week, n);
            return (
              <option key={day} value={day}>
                {formatDate(day)}
              </option>
            );
          })}
        </select>
      </label>

      <label className="field-label col-span-3">
        <span>Name</span>
        <input
          type="text"
          maxLength={100}
          required={!swaps}
          pattern=".*\S.*"
          autoComplete="off"
          placeholder={swaps ? "Same workout, new targets" : undefined}
          {...text("name")}
        />
      </label>
      <label className="field-label col-span-3">
        <span>Starts at</span>
        <input
          type="time"
          className="field"
          value={form.start}
          onChange={(e) => change({ start: e.target.value })}
        />
      </label>

      <label className="field-label col-span-3">
        <span>Minutes</span>
        <input
          type="number"
          inputMode="decimal"
          min="1"
          max="1440"
          step="any"
          required
          {...text("minutes")}
        />
      </label>
      <label className="field-label col-span-3">
        <span>RPE, 1–10</span>
        <input
          type="number"
          inputMode="decimal"
          min="1"
          max="10"
          step="any"
          required
          {...text("rpe")}
        />
      </label>

      {!lifting && (
        <DistanceField
          className={form.sport === "rowing" ? "col-span-2" : "col-span-3"}
          label={`Distance (${unit})`}
          placeholder="Optional"
          unit={unit}
          meters={form.meters}
          onChange={(meters) => change({ meters })}
        />
      )}
      {hasPace && (
        <label
          className={`field-label ${form.sport === "rowing" ? "col-span-2" : "col-span-3"}`}
        >
          <span>
            {form.sport === "rowing" ? "Split (/500m)" : `Pace (/${unit})`}
          </span>
          <input
            type="text"
            inputMode="text"
            placeholder={form.sport === "rowing" ? "2:15" : "Optional, 2:15"}
            aria-invalid={badPace}
            {...text("pace")}
          />
        </label>
      )}
      {form.sport === "rowing" && (
        <label className="field-label col-span-2">
          <span>Rate (spm)</span>
          <input
            type="number"
            inputMode="decimal"
            min="10"
            max="60"
            step="any"
            placeholder="Optional"
            {...text("rate")}
          />
        </label>
      )}
      {badPace && (
        <p role="alert" className="col-span-6 text-sm text-danger">
          Type it as minutes and seconds, like 2:15.
        </p>
      )}

      {lifting && (
        <SetsEditor
          exercises={exercises}
          day={form.day}
          onChange={(changed) => {
            setSetsChanged(true);
            setExercises(changed);
          }}
        />
      )}

      <label className="field-label col-span-6">
        <span>What to do</span>
        <textarea
          rows={form.detail.length > 40 ? 3 : 1}
          maxLength={300}
          placeholder="Optional"
          {...text("detail")}
        />
      </label>

      <div className="col-span-6 flex flex-wrap gap-2">
        <button
          disabled={saving || badPace}
          className="button button-primary flex-1"
        >
          {saving ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={onDone} className="button">
          Cancel
        </button>
      </div>
      <div className="col-span-6 -mt-1 flex justify-between">
        <button
          type="button"
          onClick={() => {
            change({ name: "", minutes: "", meters: null, pace: "", rate: "", rpe: "", detail: "" });
            setSetsChanged(true);
            setExercises([]);
          }}
          className="button button-quiet"
        >
          Clear it
        </button>
        <button
          type="button"
          onClick={() => plans.run(() => dropPlanned(workout.id))}
          className="button button-quiet button-danger"
        >
          Drop it
        </button>
      </div>
    </form>
  );
}
