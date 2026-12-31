"use client";

import { useState } from "react";
import { useAppData } from "@/components/AppData";
import DeleteButton from "@/components/DeleteButton";
import DistanceField from "@/components/DistanceField";
import EditButton from "@/components/EditButton";
import GoalProgress from "@/components/GoalProgress";
import { toDateString } from "@/lib/training";
import { unitFor } from "@/lib/units";
import { AUTO_TRACK_UNITS, WORKOUT_TYPES, type Goal } from "@/lib/types";

function GoalForm({ onDone }: { onDone: () => void }) {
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

    if (saved) onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-3">
      <label className="field-label col-span-2">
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

      {canAutoTrack && (
        <label className="flex min-h-11 items-center gap-3 col-span-2">
          <input
            type="checkbox"
            className="size-5 shrink-0"
            checked={autoTrack}
            onChange={(e) => setAutoTrack(e.target.checked)}
          />
          Track from my workouts
        </label>
      )}

      {isAuto ? (
        <>
          <label className="field-label">
            <span>Count</span>
            <select
              className="field"
              value={workoutType}
              onChange={(e) => setWorkoutType(e.target.value)}
            >
              <option value="">All workouts</option>
              {WORKOUT_TYPES.map((name) => (
                <option key={name} value={name}>
                  Only {name}
                </option>
              ))}
            </select>
          </label>

          <label className="field-label">
            <span>Starting</span>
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
            <span>Unit</span>
            <input
              className="field"
              placeholder="kg, meters"
              required
              maxLength={50}
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
            />
          </label>

          <label className="field-label">
            <span>So far</span>
            <input
              className="field"
              placeholder="Optional"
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

      <div className="col-span-2 flex gap-3">
        <button disabled={saving} className="button button-primary flex-1">
          {saving ? "Saving…" : "Save goal"}
        </button>
        <button type="button" onClick={onDone} className="button">
          Cancel
        </button>
      </div>
    </form>
  );
}

function GoalEditor({ goal, onDone }: { goal: Goal; onDone: () => void }) {
  const { preferences, editGoal, removeGoal } = useAppData();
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
    <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-3">
      <label className="field-label col-span-2">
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
          <span>Starting</span>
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
            <span>So far</span>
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

      <div className="col-span-2 flex flex-wrap gap-3">
        <button disabled={saving} className="button button-primary flex-1">
          {saving ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={onDone} className="button">
          Cancel
        </button>
        <DeleteButton
          question={`Delete "${goal.title}"? You can't undo this.`}
          onDelete={() => removeGoal(goal.id)}
        />
      </div>
    </form>
  );
}

function GoalRow({ goal }: { goal: Goal }) {
  const [editing, setEditing] = useState(false);

  return (
    <li className="py-3 last:pb-0">
      {editing ? (
        <GoalEditor goal={goal} onDone={() => setEditing(false)} />
      ) : (
        <GoalProgress
          goal={goal}
          action={
            <EditButton
              label={`Edit ${goal.title}`}
              onClick={() => setEditing(true)}
            />
          }
        />
      )}
    </li>
  );
}

export default function GoalsCard() {
  const { goals } = useAppData();
  const [adding, setAdding] = useState(false);

  return (
    <section className="card card-wide min-w-0 space-y-2 p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-bold">Goals</h2>
        {!adding && (
          <button
            onClick={() => setAdding(true)}
            className="-my-2 min-h-11 cursor-pointer text-sm font-semibold text-primary"
          >
            Add goal
          </button>
        )}
      </div>
      {adding && <GoalForm onDone={() => setAdding(false)} />}
      {goals.length > 0 ? (
        <ul className="divide-y divide-line">
          {goals.map((goal) => (
            <GoalRow key={goal.id} goal={goal} />
          ))}
        </ul>
      ) : (
        !adding && (
          <p className="text-sm text-muted">
            Pick a distance, time or load, and your workouts count toward it.
          </p>
        )
      )}
    </section>
  );
}
