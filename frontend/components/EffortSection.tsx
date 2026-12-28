"use client";

import { useState } from "react";
import { useAppData } from "@/components/AppData";
import { KG_PER_LB } from "@/lib/lifting";
import type { EffortProfile } from "@/lib/types";


const SEXES = [
  ["male", "Male"],
  ["female", "Female"],
];

const FITNESS_LEVELS = [
  ["low", "Below average"],
  ["average", "Average"],
  ["good", "Good, trains regularly"],
  ["excellent", "Excellent, competes"],
];

function Choice({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: string[][];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="field-label">
      <span>{label}</span>
      <select
        className="field"
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="" disabled>
          Choose
        </option>
        {options.map(([name, text]) => (
          <option key={name} value={name}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

// The profile that RPE estimates start from. Without it, nothing is estimated.
export default function EffortSection() {
  const { user, workouts, preferences, saveEffortProfile } = useAppData();
  const unit = preferences.weight_unit;
  const perUnit = unit === "lb" ? KG_PER_LB : 1;

  const [birthYear, setBirthYear] = useState(String(user?.birth_year ?? ""));
  const [sex, setSex] = useState<string>(user?.sex ?? "");
  const [fitness, setFitness] = useState<string>(user?.fitness_level ?? "");
  // Null until it's typed in, so that switching units shows the same weight.
  const [typedWeight, setTypedWeight] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState("");

  const savedWeight = user?.weight_kg
    ? String(Math.round((user.weight_kg / perUnit) * 10) / 10)
    : "";
  const weight = typedWeight ?? savedWeight;
  const estimated = workouts.filter((w) => w.estimated_rpe).length;

  async function save(profile: EffortProfile, message: string) {
    setSaving(true);
    setDone("");
    const saved = await saveEffortProfile(profile);
    if (saved) {
      setTypedWeight(null);
      setDone(message);
    }
    setSaving(false);
    return saved;
  }

  return (
    <section className="card card-wide space-y-3 p-4">
      <h2 className="font-bold">Effort estimates</h2>
      <p className="text-muted">
        Fill this in and workouts without an RPE get an estimated one. It
        compares your pace with your best efforts and with what&apos;s typical
        for you, and uses heart rate when there is one. Without pace or heart
        rate it&apos;s only a usual value for the type of workout. An RPE you
        type always wins.
      </p>

      <form
        className="grid grid-cols-2 gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          save(
            {
              birth_year: Number(birthYear),
              sex: sex as EffortProfile["sex"],
              weight_kg:
                typedWeight === null && user?.weight_kg
                  ? user.weight_kg
                  : Number(weight) * perUnit,
              fitness_level: fitness as EffortProfile["fitness_level"],
            },
            "Saved. Your estimates are up to date."
          );
        }}
      >
        <label className="field-label">
          <span>Birth year</span>
          <input
            className="field"
            type="number"
            inputMode="numeric"
            required
            min="1900"
            step="1"
            value={birthYear}
            onChange={(e) => setBirthYear(e.target.value)}
          />
        </label>
        <label className="field-label">
          <span>Weight ({unit})</span>
          <input
            className="field"
            type="number"
            inputMode="decimal"
            required
            min="0"
            step="any"
            value={weight}
            onChange={(e) => setTypedWeight(e.target.value)}
          />
        </label>
        <Choice label="Sex" options={SEXES} value={sex} onChange={setSex} />
        <Choice
          label="Fitness for your age"
          options={FITNESS_LEVELS}
          value={fitness}
          onChange={setFitness}
        />

        <div className="col-span-2 space-y-3">
          <div className="flex flex-wrap gap-3">
            <button disabled={saving} className="button button-primary">
              {saving ? "Saving…" : "Save and estimate"}
            </button>
            {user?.fitness_level && (
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  const removed = await save(
                    {
                      birth_year: null,
                      sex: null,
                      weight_kg: null,
                      fitness_level: null,
                    },
                    "Your estimates and these details are gone."
                  );
                  if (removed) {
                    setBirthYear("");
                    setSex("");
                    setFitness("");
                  }
                }}
                className="button button-quiet"
              >
                Remove estimates
              </button>
            )}
          </div>
          {done && (
            <p role="status" className="text-success">
              {done}
            </p>
          )}
          {estimated > 0 && (
            <p className="text-sm text-muted">
              {estimated} {estimated === 1 ? "workout has" : "workouts have"} an
              estimated RPE. These are rough guesses, not a medical or
              scientific measurement.
            </p>
          )}
        </div>
      </form>
    </section>
  );
}
