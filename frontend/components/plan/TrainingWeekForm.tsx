"use client";

import { useState } from "react";
import { useAppData } from "@/components/AppData";
import { mondayOf } from "@/lib/training";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

// How much the user trains, for the weekly plan to start from.
export default function TrainingWeekForm() {
  const { user, today, saveEffortProfile } = useAppData();

  const [usual, setUsual] = useState(String(user?.weekly_hours ?? ""));
  const [most, setMost] = useState(String(user?.max_weekly_hours ?? ""));
  const [easyRow, setEasyRow] = useState(String(user?.easy_row_meters ?? ""));
  const [days, setDays] = useState(user?.free_days ?? ALL_DAYS);
  // Null until it's changed. Planning after a break can move it.
  const [typedStart, setTypedStart] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  const start = typedStart ?? user?.plan_start ?? (today && mondayOf(today));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setDone(false);
    const saved = await saveEffortProfile({
      weekly_hours: Number(usual),
      max_weekly_hours: most ? Number(most) : null,
      easy_row_meters: easyRow ? Number(easyRow) : null,
      free_days: days.length === 7 ? null : days,
      plan_start: start,
    });
    if (saved) setTypedStart(null);
    setDone(saved);
    setSaving(false);
  }

  return (
    <section className="card card-wide space-y-3 p-4">
      <h2 className="font-bold">Your training week</h2>
      <p className="text-muted">
        The weekly plan starts from this. Count everything, team practices and
        lifts included.
      </p>

      <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-3">
        <label className="field-label">
          <span>Hours in a usual week</span>
          <input
            className="field"
            type="number"
            inputMode="decimal"
            min="1"
            max="40"
            step="0.5"
            required
            value={usual}
            onChange={(e) => setUsual(e.target.value)}
          />
        </label>
        <label className="field-label">
          <span>Most hours in a week</span>
          <input
            className="field"
            type="number"
            inputMode="decimal"
            // The browser says so when it's below the usual week.
            min={usual || "1"}
            max="40"
            step="0.5"
            placeholder="Optional"
            value={most}
            onChange={(e) => setMost(e.target.value)}
          />
        </label>
        <label className="field-label">
          <span>Shortest easy row (m)</span>
          <input
            className="field"
            type="number"
            inputMode="numeric"
            min="1000"
            max="20000"
            step="500"
            placeholder="Optional"
            value={easyRow}
            onChange={(e) => setEasyRow(e.target.value)}
          />
        </label>
        <label className="field-label">
          <span>Four weeks start on</span>
          <input
            className="field"
            type="date"
            required
            value={start}
            onChange={(e) => setTypedStart(e.target.value)}
          />
        </label>

        <fieldset className="col-span-2 space-y-1">
          <legend className="text-sm font-medium">
            Days the app can add workouts
          </legend>
          <div className="grid grid-cols-7 gap-1">
            {DAYS.map((name, day) => (
              <label
                key={name}
                className="flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-control text-sm font-semibold has-checked:border-primary has-checked:bg-primary has-checked:text-on-primary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-chart"
              >
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={days.includes(day)}
                  // At least one has to stay.
                  disabled={days.length === 1 && days.includes(day)}
                  onChange={(e) =>
                    setDays(
                      e.target.checked
                        ? [...days, day].sort()
                        : days.filter((d) => d !== day)
                    )
                  }
                />
                {name}
              </label>
            ))}
          </div>
        </fieldset>

        <p className="col-span-2 text-sm text-muted">
          Weeks go easy, hard, easy, medium, and always start on a Monday. The
          most hours is a limit, not a target.
        </p>

        <div className="col-span-2 flex flex-wrap items-center gap-3">
          <button disabled={saving} className="button button-primary">
            {saving ? "Saving…" : "Save training week"}
          </button>
          {done && (
            <p role="status" className="text-success">
              Saved.
            </p>
          )}
        </div>
      </form>
    </section>
  );
}
