"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { errorMessage, useAppData } from "@/components/AppData";
import EditButton from "@/components/EditButton";
import TimeField from "@/components/TimeField";
import { getUsualNumbers, setUsualNumber } from "@/lib/api";
import { formatWeight, fromKg, toKg } from "@/lib/lifting";
import { TESTS, testName, testTime } from "@/lib/tests";
import { formatDate } from "@/lib/training";
import { formatPace, paceMeters, unitFor } from "@/lib/units";
import type { Preferences, UsualInput, UsualNumbers } from "@/lib/types";

const LIFTS_SHOWN = 6;

type Row = {
  key: string;
  label: string;
  // Null while nothing is known.
  value: string | null;
  // Where it comes from.
  detail: string;
  typed: boolean;
  // What the fields start with, and what they turn into. Null if it's wrong.
  // Without any, it can't be changed here.
  // A time is in minutes, as text.
  fields: { label: string; text: string; isTime?: boolean }[];
  read: (texts: string[]) => Omit<UsualInput, "key"> | null;
};

// To the tenth of a second, like the one on the screen.
const timeText = (minutes: number) => String(Math.round(minutes * 600) / 600);

const plural = (count: number, noun: string) =>
  `${count} ${noun}${count === 1 ? "" : "s"}`;

function source(count: number | null, enough: number, noun: string) {
  if (count === null) return "Typed by you";
  return count < enough
    ? `A guess, from ${plural(count, noun)}`
    : `From your last ${plural(count, noun)}`;
}

function paceRows(usual: UsualNumbers, preferences: Preferences): Row[] {
  const unit = unitFor("running", preferences);
  return (
    [
      ["easy_row", "Easy rows", "rowing", "row"],
      ["hard_row", "Hard rows", "rowing", "row"],
      ["easy_run", "Easy runs", "running", "run"],
      ["hard_run", "Hard runs", "running", "run"],
    ] as const
  ).map(([key, label, sport, noun]) => {
    // A test says more than a few hard rows do.
    const test = key === "hard_row" ? usual.hard_rows_from : null;
    const pace = test
      ? { speed: test.speed, count: 0 }
      : usual.paces.find((p) => p.key === key);
    const meters = paceMeters(sport, preferences);
    // A tenth in a running pace is only worth showing if the user typed it.
    const hasTenth =
      pace?.count === null && Math.round((meters / pace.speed) * 600) % 10 > 0;
    const text =
      pace &&
      formatPace(
        pace.speed,
        sport,
        preferences,
        sport === "rowing" || hasTenth ? 1 : 0
      );
    const per = sport === "rowing" ? "/500m" : `/${unit}`;
    return {
      key,
      label,
      value: pace ? `${text} ${per}` : null,
      detail: test
        ? `From your ${testName(test.key)} on ${formatDate(test.day)}`
        : pace
          ? source(pace.count, usual.enough, noun)
          : "None logged yet",
      typed: pace?.count === null,
      fields: [
        {
          label: `${sport === "rowing" ? "Split" : "Pace"} (${per})`,
          text: pace ? timeText(meters / pace.speed) : "",
          isTime: true,
        },
      ],
      read: ([typed]) => {
        const minutes = Number(typed);
        return minutes ? { speed: meters / minutes } : null;
      },
    };
  });
}

// Tests have a history of their own, so they're changed there.
function testRows(usual: UsualNumbers): Row[] {
  return TESTS.flatMap(({ key, label }) => {
    const test = usual.tests.find((t) => t.key === key);
    return test
      ? {
          key,
          label,
          value: testTime(test),
          detail: formatDate(test.day),
          typed: false,
          fields: [],
          read: () => null,
        }
      : [];
  });
}

function readLift(
  exercise: string,
  weight: string,
  reps: string,
  preferences: Preferences
) {
  const kg = toKg(Number(weight), preferences.weight_unit);
  const count = Number(reps);
  return kg > 0 && Number.isInteger(count) && count >= 1 && count <= 12
    ? { exercise, weight_kg: kg, reps: count }
    : null;
}

function liftRows(usual: UsualNumbers, preferences: Preferences): Row[] {
  const unit = preferences.weight_unit;
  // Half a kilo or a pound is as fine as a usual weight gets.
  const round = (kg: number) =>
    toKg(
      unit === "lb"
        ? Math.round(fromKg(kg, unit))
        : Math.round(kg * 2) / 2,
      unit
    );
  return usual.lifts.map((lift) => ({
    key: lift.key,
    label: lift.exercise,
    value: `${formatWeight(round(lift.weight_kg), unit)} × ${lift.reps}`,
    detail: [
      lift.count !== null && lift.count >= usual.enough
        ? `Your best ${lift.count} times lately`
        : lift.agreed
          ? `You agreed to it ${formatDate(lift.agreed)}`
          : source(lift.count, usual.enough, "time"),
      lift.best_weight_kg &&
        `best ${formatWeight(lift.best_weight_kg, unit)} × ${lift.best_reps}`,
    ]
      .filter(Boolean)
      .join(" · "),
    typed: lift.count === null,
    fields: [
      {
        label: `Weight (${unit})`,
        text: String(fromKg(round(lift.weight_kg), unit)),
      },
      { label: "Reps, 1–12", text: String(lift.reps) },
    ],
    read: ([weight, reps]) =>
      readLift(lift.exercise, weight, reps, preferences),
  }));
}

function NumberRow({
  row,
  save,
}: {
  row: Row;
  save: (data: UsualInput) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [texts, setTexts] = useState<string[]>([]);
  const [wrong, setWrong] = useState(false);
  const [saving, setSaving] = useState(false);

  async function send(data: UsualInput) {
    setSaving(true);
    const saved = await save(data);
    setSaving(false);
    if (saved) setEditing(false);
  }

  return (
    <li className="px-4 py-3">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-semibold break-words">{row.label}</p>
          <p className="text-xs text-muted">{row.detail}</p>
        </div>
        <p className="shrink-0 font-semibold tabular-nums">
          {row.value ?? <span className="text-muted">–</span>}
        </p>
        {row.fields.length > 0 ? (
          <EditButton
            label={`Edit ${row.label}`}
            onClick={() => {
              setTexts(row.fields.map((f) => f.text));
              setWrong(false);
              setEditing(!editing);
            }}
          />
        ) : (
          // So that the numbers line up.
          <span className="-mr-3 w-11" />
        )}
      </div>
      {editing && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const data = row.read(texts);
            setWrong(!data);
            if (data) send({ key: row.key, ...data });
          }}
          className="mt-3 space-y-3"
        >
          <div className="flex gap-3">
            {row.fields.map((field, index) => {
              const change = (text: string) =>
                setTexts(texts.map((t, n) => (n === index ? text : t)));
              return field.isTime ? (
                <TimeField
                  key={field.label}
                  label={field.label}
                  className="w-44"
                  minutes={texts[index]}
                  onChange={change}
                />
              ) : (
                <label key={field.label} className="field-label flex-1">
                  <span>{field.label}</span>
                  <input
                    className="field"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={texts[index]}
                    onChange={(e) => change(e.target.value)}
                  />
                </label>
              );
            })}
          </div>
          {wrong && (
            <p role="alert" className="text-sm text-danger">
              {row.fields[0].isTime
                ? "Type the minutes and seconds."
                : "Type a weight, and 1 to 12 reps."}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button disabled={saving} className="button button-primary">
              Save
            </button>
            {row.typed && (
              <button
                type="button"
                disabled={saving}
                onClick={() => send({ key: row.key })}
                className="button"
              >
                Use my log
              </button>
            )}
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="button button-quiet"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </li>
  );
}

function AddLift({ save }: { save: (data: UsualInput) => Promise<boolean> }) {
  const { preferences } = useAppData();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [weight, setWeight] = useState("");
  const [reps, setReps] = useState("5");

  if (!open) {
    return (
      <li className="px-4 py-3">
        <button onClick={() => setOpen(true)} className="link">
          Add a lift
        </button>
      </li>
    );
  }

  const data = readLift(name.trim(), weight, reps, preferences);
  const field = (
    label: string,
    value: string,
    onChange: (value: string) => void
  ) => (
    <label className="field-label">
      <span>{label}</span>
      <input
        className="field"
        type="text"
        autoComplete="off"
        maxLength={80}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );

  return (
    <li className="px-4 py-3">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (data && (await save({ key: "lift:", ...data }))) {
            setOpen(false);
            setName("");
            setWeight("");
          }
        }}
        className="space-y-3"
      >
        {field("Exercise", name, setName)}
        <div className="grid grid-cols-2 gap-3">
          {field(`Weight (${preferences.weight_unit})`, weight, setWeight)}
          {field("Reps, 1–12", reps, setReps)}
        </div>
        <div className="flex gap-2">
          <button
            disabled={!data || !name.trim()}
            className="button button-primary"
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="button button-quiet"
          >
            Cancel
          </button>
        </div>
      </form>
    </li>
  );
}

// Usual paces, tests and weights. The day's workout takes its targets from them.
export default function UsualNumbersSection() {
  const { user, workouts, preferences, notify } = useAppData();
  const [usual, setUsual] = useState<UsualNumbers | null>(null);
  const [error, setError] = useState("");
  const [all, setAll] = useState(false);

  useEffect(() => {
    let current = true;
    getUsualNumbers()
      .then((found) => current && setUsual(found))
      .catch((err) => current && setError(errorMessage(err)));
    return () => {
      current = false;
    };
  }, [user, workouts]);

  async function save(data: UsualInput) {
    setError("");
    try {
      setUsual(await setUsualNumber(data));
      notify("Saved");
      return true;
    } catch (err) {
      setError(errorMessage(err));
      return false;
    }
  }

  const group = (title: string, rows: Row[], more?: React.ReactNode) => (
    <div>
      <h3 className="px-4 pt-2 text-sm font-semibold text-muted">{title}</h3>
      <ul className="divide-y divide-line">
        {rows.map((row) => (
          <NumberRow key={row.key} row={row} save={save} />
        ))}
        {more}
      </ul>
    </div>
  );

  const paces = usual ? paceRows(usual, preferences) : [];
  const lifts = usual ? liftRows(usual, preferences) : [];

  return (
    <section className="card card-wide space-y-2 py-4">
      <div className="space-y-1 px-4">
        <h2 className="font-bold">Your usual numbers</h2>
        <p className="text-sm text-muted">
          Each day&apos;s targets come from these. Type one to use yours.
        </p>
      </div>
      {error && (
        <p role="alert" className="px-4 text-sm text-danger">
          {error}
        </p>
      )}
      {usual && (
        <>
          {group(
            "Rowing",
            [...paces.slice(0, 2), ...testRows(usual)],
            <li className="px-4 py-3">
              <Link href="/progress#tests" className="link">
                Add a test
              </Link>
            </li>
          )}
          {group("Running", paces.slice(2))}
          {group(
            "Lifting",
            all ? lifts : lifts.slice(0, LIFTS_SHOWN),
            <>
              {!all && lifts.length > LIFTS_SHOWN && (
                <li className="px-4 py-3">
                  <button onClick={() => setAll(true)} className="link">
                    Show all {lifts.length}
                  </button>
                </li>
              )}
              <AddLift save={save} />
            </>
          )}
        </>
      )}
    </section>
  );
}
