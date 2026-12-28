"use client";

import { useState } from "react";
import { useAppData } from "@/components/AppData";
import DistanceField from "@/components/DistanceField";
import GoalProgress from "@/components/GoalProgress";
import { toDateString } from "@/lib/training";
import { unitFor } from "@/lib/units";
import { AUTO_TRACK_UNITS, WORKOUT_TYPES, type Goal } from "@/lib/types";

function GoalForm() {
  const { today, preferences, addGoal } = useAppData();

  const [type, setType] = useState("distance");
  const [title, setTitle] = useState("");
  const [target, setTarget] = useState("");
  const [targetMeters, setTargetMeters] = useState<number | null>(null);
  const [current, setCurrent] = useState("");
  // Null until the user types one.
  const [typedUnit, setUnit] = useState<string | null>(null);
  const [autoTrack, setAutoTrack] = useState(true);
  const [workoutType, setWorkoutType] = useState("");
  // Empty means today.
  const [startDate, setStartDate] = useState("");
  const [saving, setSaving] = useState(false);

  const canAutoTrack = type in AUTO_TRACK_UNITS;
  const isAuto = canAutoTrack && autoTrack;
  const isDistance = isAuto && type === "distance";
  const distanceUnit = unitFor(workoutType, preferences);
  const unit = typedUnit ?? (type === "strength" ? preferences.weight_unit : "");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);

    const saved = await addGoal({
      goal_type: type,
      title,
      target_value: isDistance ? (targetMeters ?? 0) : Number(target),
      ...(isAuto
        ? {
            tracking: "auto",
            unit: AUTO_TRACK_UNITS[type],
            workout_type: workoutType || undefined,
            start_date: startDate || toDateString(new Date()),
          }
        : {
            tracking: "manual",
            unit,
            current_value: current ? Number(current) : 0,
          }),
    });

    setSaving(false);

    if (saved) {
      setTitle("");
      setTarget("");
      setTargetMeters(null);
      setCurrent("");
      setStartDate("");
    }
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
      <label className="field-label">
        <span>Title</span>
        <input
          className="field"
          required
          maxLength={255}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>

      <label className="field-label">
        <span>Type</span>
        <select
          className="field"
          value={type}
          onChange={(e) => setType(e.target.value)}
        >
          <option value="distance">Distance</option>
          <option value="time">Time</option>
          <option value="load">Training load</option>
          <option value="strength">Strength</option>
        </select>
      </label>

      {canAutoTrack && (
        <label className="flex min-h-11 items-center gap-3 sm:col-span-2">
          <input
            type="checkbox"
            className="size-5 shrink-0"
            checked={autoTrack}
            onChange={(e) => setAutoTrack(e.target.checked)}
          />
          Track progress automatically from my workouts
        </label>
      )}

      {isDistance ? (
        <DistanceField
          label={`Target (${distanceUnit})`}
          unit={distanceUnit}
          meters={targetMeters}
          onChange={setTargetMeters}
          required
        />
      ) : (
        <label className="field-label">
          <span>{isAuto ? `Target (${AUTO_TRACK_UNITS[type]})` : "Target"}</span>
          <input
            className="field"
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            required
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          />
        </label>
      )}

      {isAuto ? (
        <>
          <label className="field-label">
            <span>Workouts to count</span>
            <select
              className="field"
              value={workoutType}
              onChange={(e) => setWorkoutType(e.target.value)}
            >
              <option value="">All types</option>
              {WORKOUT_TYPES.map((name) => (
                <option key={name} value={name}>
                  Only {name}
                </option>
              ))}
            </select>
          </label>

          <label className="field-label">
            <span>Count workouts from</span>
            <input
              className="field"
              type="date"
              value={startDate || today}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </label>
        </>
      ) : (
        <>
          <label className="field-label">
            <span>Unit, such as kg or meters</span>
            <input
              className="field"
              required
              maxLength={50}
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
            />
          </label>

          <label className="field-label">
            <span>Where you are now (optional)</span>
            <input
              className="field"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
            />
          </label>
        </>
      )}

      <button
        disabled={saving}
        className="button button-primary sm:col-span-2"
      >
        {saving ? "Saving…" : "Save goal"}
      </button>
    </form>
  );
}

function GoalEditor({ goal, onDone }: { goal: Goal; onDone: () => void }) {
  const { preferences, editGoal } = useAppData();
  const isAuto = goal.tracking === "auto";
  const isDistance = isAuto && goal.goal_type === "distance";
  const distanceUnit = unitFor(goal.workout_type, preferences);

  const [title, setTitle] = useState(goal.title);
  const [target, setTarget] = useState(String(goal.target_value));
  const [targetMeters, setTargetMeters] = useState<number | null>(
    goal.target_value
  );
  const [current, setCurrent] = useState(String(goal.current_value));
  const [unit, setUnit] = useState(goal.unit);
  const [startDate, setStartDate] = useState(goal.start_date ?? "");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);

    const saved = await editGoal(goal.id, {
      title,
      target_value: isDistance ? (targetMeters ?? 0) : Number(target),
      ...(isAuto
        ? { start_date: startDate || undefined }
        : { current_value: Number(current), unit }),
    });

    setSaving(false);
    if (saved) onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-4">
      <label className="field-label">
        <span>Title</span>
        <input
          className="field"
          required
          maxLength={255}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>

      {isDistance ? (
        <DistanceField
          label={`Target (${distanceUnit})`}
          unit={distanceUnit}
          meters={targetMeters}
          onChange={setTargetMeters}
          required
        />
      ) : (
        <label className="field-label">
          <span>{isAuto ? `Target (${goal.unit})` : "Target"}</span>
          <input
            className="field"
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            required
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          />
        </label>
      )}

      {isAuto ? (
        <label className="field-label">
          <span>Count workouts from</span>
          <input
            className="field"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
        </label>
      ) : (
        <>
          <label className="field-label">
            <span>Where you are now</span>
            <input
              className="field"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              required
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
            />
          </label>

          <label className="field-label">
            <span>Unit</span>
            <input
              className="field"
              required
              maxLength={50}
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
            />
          </label>
        </>
      )}

      <div className="flex gap-3">
        <button disabled={saving} className="button button-primary flex-1">
          {saving ? "Saving…" : "Save changes"}
        </button>
        <button type="button" onClick={onDone} className="button">
          Cancel
        </button>
      </div>
    </form>
  );
}

function GoalCard({ goal }: { goal: Goal }) {
  const { removeGoal } = useAppData();
  const [editing, setEditing] = useState(false);

  return (
    <li className="card card-wide">
      {editing ? (
        <div className="p-4 sm:p-5">
          <GoalEditor goal={goal} onDone={() => setEditing(false)} />
        </div>
      ) : (
        <>
          <div className="p-4 sm:p-5">
            <GoalProgress goal={goal} />
          </div>
          <div className="flex gap-1 border-t border-line px-2 py-1">
            <button
              onClick={() => setEditing(true)}
              className="button button-quiet"
            >
              Edit
            </button>
            <button
              onClick={() => removeGoal(goal.id)}
              className="button button-quiet button-danger"
            >
              Delete
            </button>
          </div>
        </>
      )}
    </li>
  );
}

export default function GoalsPage() {
  const { goals } = useAppData();

  return (
    <>
      <h1 className="text-2xl font-bold">Goals</h1>

      {goals.length === 0 ? (
        <p className="text-muted">No goals yet. Add your first one below.</p>
      ) : (
        <ul className="grid items-start gap-4 md:grid-cols-2">
          {goals.map((goal) => (
            <GoalCard key={goal.id} goal={goal} />
          ))}
        </ul>
      )}

      <section className="card card-wide space-y-4 p-4 sm:p-6">
        <h2 className="text-lg font-bold">Add a goal</h2>
        <GoalForm />
      </section>
    </>
  );
}
