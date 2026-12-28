"use client";

import { useEffect, useState } from "react";
import { useAppData } from "@/components/AppData";
import { getHeartRates } from "@/lib/api";
import { KG_PER_LB } from "@/lib/lifting";
import type { EffortProfile, HeartRates } from "@/lib/types";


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

function HeartRateField({
  label,
  range: [min, max],
  found,
  value,
  onChange,
}: {
  label: string;
  range: [number, number];
  // What's used while nothing is typed.
  found: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="field-label">
      <span>{label}</span>
      <input
        className="field"
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step="1"
        placeholder="Optional"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {!value && found && (
        <span className="text-sm font-normal text-muted">{found}</span>
      )}
    </label>
  );
}

// What the app knows about the user. RPE estimates start from it, and nothing
// is estimated until the first four are filled in.
export default function BackgroundSection() {
  const { user, workouts, preferences, saveEffortProfile } = useAppData();
  const unit = preferences.weight_unit;
  const perUnit = unit === "lb" ? KG_PER_LB : 1;

  const [birthYear, setBirthYear] = useState(String(user?.birth_year ?? ""));
  const [sex, setSex] = useState<string>(user?.sex ?? "");
  const [fitness, setFitness] = useState<string>(user?.fitness_level ?? "");
  // Null until it's typed in, so that switching units shows the same weight.
  const [typedWeight, setTypedWeight] = useState<string | null>(null);
  const [maxRate, setMaxRate] = useState(String(user?.max_heart_rate ?? ""));
  const [restingRate, setRestingRate] = useState(
    String(user?.resting_heart_rate ?? "")
  );
  const [rates, setRates] = useState<HeartRates | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState("");

  const savedWeight = user?.weight_kg
    ? String(Math.round((user.weight_kg / perUnit) * 10) / 10)
    : "";
  const weight = typedWeight ?? savedWeight;
  const estimated = workouts.filter((w) => w.estimated_rpe).length;
  const answers = workouts.flatMap((w) =>
    w.estimated_rpe && w.estimate_answer ? [w.estimate_answer] : []
  );
  const count = (answer: string) => answers.filter((a) => a === answer).length;

  // A sync or a save can change them. Without them the fields still work.
  useEffect(() => {
    let current = true;
    getHeartRates()
      .then((found) => current && setRates(found))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [user, workouts]);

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
      <p className="text-muted">
        Fill this in and the app works out the RPE of your workouts. It
        compares your pace with your best efforts, your sets with your best
        lifts, and your heart rate with your resting and maximum ones. With
        none of those it&apos;s only a usual value for the type of workout.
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
              max_heart_rate: maxRate ? Number(maxRate) : null,
              resting_heart_rate: restingRate ? Number(restingRate) : null,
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
        <HeartRateField
          label="Resting heart rate"
          range={[25, 110]}
          found={
            rates?.resting_from === "garmin" && rates.resting
              ? `Using ${Math.round(rates.resting)} from Garmin`
              : ""
          }
          value={restingRate}
          onChange={setRestingRate}
        />
        <HeartRateField
          label="Maximum heart rate"
          range={[120, 230]}
          found={
            rates?.max_from === "recorded"
              ? `Using ${rates.max}, reached in two workouts`
              : rates?.max_from === "age"
                ? `Using ${rates.max}, a guess from your age`
                : ""
          }
          value={maxRate}
          onChange={setMaxRate}
        />
        <p className="col-span-2 text-sm text-muted">
          A maximum you&apos;ve seen in an all-out test is best. The guess from
          age is often 10 beats off.
        </p>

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
                      max_heart_rate: null,
                      resting_heart_rate: null,
                    },
                    "Your estimates and what you typed here are gone."
                  );
                  if (removed) {
                    setBirthYear("");
                    setSex("");
                    setFitness("");
                    setMaxRate("");
                    setRestingRate("");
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
          {answers.length > 0 && (
            <p className="text-sm text-muted">
              You&apos;ve said how {answers.length} felt: {count("easier")}{" "}
              easier, {count("right")} about right, {count("harder")} harder.
              Each answer moves that workout by one point.
            </p>
          )}
        </div>
      </form>
    </section>
  );
}
