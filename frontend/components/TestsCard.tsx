"use client";

import { useEffect, useState } from "react";
import { X } from "@phosphor-icons/react";
import { errorMessage, useAppData } from "@/components/AppData";
import Figure from "@/components/Figure";
import TimeField from "@/components/TimeField";
import { addTest, deleteTest, getUsualNumbers } from "@/lib/api";
import { TESTS, testName, testSplit, testTime } from "@/lib/tests";
import { formatDate } from "@/lib/training";
import { formatTime } from "@/lib/units";
import type { RowingTest, RowingTestInput, UsualNumbers } from "@/lib/types";

const SHOWN = 4;

function TestForm({
  kind,
  onSave,
  onCancel,
}: {
  kind: string;
  onSave: (data: RowingTestInput) => Promise<void>;
  onCancel: () => void;
}) {
  const { today } = useAppData();
  const [key, setKey] = useState(kind);
  const [day, setDay] = useState(today);
  const [time, setTime] = useState("");
  const [rest, setRest] = useState("2");
  const [saving, setSaving] = useState(false);
  const { pieces } = TESTS.find((t) => t.key === key)!;

  return (
    <form
      className="grid grid-cols-2 gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        await onSave({
          key,
          day,
          minutes: Number(time) * pieces,
          // There's none after the last piece.
          rest_minutes: pieces > 1 ? Number(rest) * (pieces - 1) : null,
        });
        setSaving(false);
      }}
    >
      <label className="field-label">
        <span>Test</span>
        <select
          className="field"
          value={key}
          onChange={(e) => setKey(e.target.value)}
        >
          {TESTS.map(({ key, label }) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="field-label">
        <span>Date</span>
        <input
          className="field"
          type="date"
          required
          max={today}
          value={day}
          onChange={(e) => setDay(e.target.value)}
        />
      </label>
      <TimeField
        label={pieces > 1 ? "Average split" : "Time"}
        minutes={time}
        onChange={setTime}
      />
      {pieces > 1 && (
        <label className="field-label">
          <span>Rest each time (min)</span>
          <input
            className="field"
            type="number"
            required
            min={0.5}
            max={15}
            step={0.5}
            value={rest}
            onChange={(e) => setRest(e.target.value)}
          />
        </label>
      )}
      <div className="col-span-2 flex gap-3">
        <button
          disabled={saving || !Number(time)}
          className="button button-primary flex-1"
        >
          Save
        </button>
        <button type="button" onClick={onCancel} className="button">
          Cancel
        </button>
      </div>
    </form>
  );
}

// Rowing tests over time. Hard rows take their pace from the latest one.
export default function TestsCard() {
  const { workouts, notify } = useAppData();
  const [usual, setUsual] = useState<UsualNumbers | null>(null);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  // Null until the user picks one.
  const [picked, setPicked] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  // The one that's about to be deleted.
  const [asking, setAsking] = useState<number | null>(null);

  useEffect(() => {
    let current = true;
    getUsualNumbers()
      .then((found) => {
        if (!current) return;
        setUsual(found);
        // The card wasn't there yet when the page opened.
        if (window.location.hash === "#tests") {
          document.getElementById("tests")?.scrollIntoView();
        }
      })
      .catch((err) => current && setError(errorMessage(err)));
    return () => {
      current = false;
    };
  }, [workouts]);

  async function run(action: () => Promise<UsualNumbers>, done: string) {
    setError("");
    try {
      setUsual(await action());
      notify(done);
      return true;
    } catch (err) {
      setError(errorMessage(err));
      return false;
    }
  }

  const tests = usual?.tests ?? [];
  const kinds = TESTS.filter(({ key }) => tests.some((t) => t.key === key));
  const kind =
    kinds.find((k) => k.key === picked)?.key ?? kinds[0]?.key ?? "test_2000";
  const { pieces } = TESTS.find((t) => t.key === kind)!;
  const ofKind = tests.filter((t) => t.key === kind);
  const [latest] = ofKind;
  const best = ofKind.reduce<RowingTest | undefined>(
    (best, t) => (best && best.minutes <= t.minutes ? best : t),
    undefined
  );
  const from = usual?.hard_rows_from;

  // In seconds of what's shown, next to the test before it.
  function change(index: number) {
    const before = ofKind[index + 1];
    if (!before) return null;
    const seconds =
      Math.round(((ofKind[index].minutes - before.minutes) * 600) / pieces) / 10;
    if (seconds === 0) return "same";
    return `${Math.abs(seconds).toFixed(1)}s ${seconds < 0 ? "faster" : "slower"}`;
  }

  return (
    <section
      id="tests"
      aria-label="Rowing tests"
      className="card card-wide scroll-mt-20 space-y-3 p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-bold">Rowing tests</h2>
        {!adding && (
          <button onClick={() => setAdding(true)} className="link">
            Add test
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      {adding && (
        <TestForm
          kind={kind}
          onCancel={() => setAdding(false)}
          onSave={async (data) => {
            if (await run(() => addTest(data), "Test saved")) {
              setPicked(data.key);
              setAdding(false);
            }
          }}
        />
      )}
      {usual && !latest && !adding && (
        <p className="text-sm text-muted">
          No tests yet. A test sets the pace of your hard rows.
        </p>
      )}
      {latest && best && (
        <>
          {kinds.length > 1 && (
            <div role="group" aria-label="Which test" className="-mx-3 flex flex-wrap">
              {kinds.map(({ key, label }) => (
                <button
                  key={key}
                  aria-pressed={key === kind}
                  onClick={() => {
                    setPicked(key);
                    setAll(false);
                  }}
                  className={`min-h-9 cursor-pointer rounded-full px-3 text-sm font-semibold ${
                    key === kind ? "bg-track" : "text-muted"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <dl className="flex flex-wrap gap-x-7 gap-y-3">
            <Figure label="Latest" value={testTime(latest)} />
            {(kind === "test_2000" || kind === "test_5000") && (
              <Figure
                label="Split"
                value={formatTime(testSplit(latest), 1)}
                unit="/500m"
              />
            )}
            <Figure label="Best" value={testTime(best)} />
          </dl>
          {from && (
            <p className="text-sm">
              Hard intervals aim for about {formatTime(500 / from.speed, 1)}{" "}
              /500m, from your {testName(from.key)} on {formatDate(from.day)}.
            </p>
          )}
          <ul className="divide-y divide-line">
            {(all ? ofKind : ofKind.slice(0, SHOWN)).map((test, index) => (
              <li key={test.day} className="py-2">
                <div className="flex items-center gap-3">
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold tabular-nums">
                      {testTime(test)}
                    </span>
                    <span className="block text-xs text-muted">
                      {formatDate(test.day)}
                      {test.rest_minutes &&
                        ` · ${test.rest_minutes / (pieces - 1)} min rest`}
                      {test.workout_id && " · from your log"}
                    </span>
                  </span>
                  <span
                    className={`text-sm tabular-nums ${
                      change(index)?.endsWith("faster")
                        ? "font-semibold text-good"
                        : "text-muted"
                    }`}
                  >
                    {change(index)}
                  </span>
                  {test.id && asking !== test.id && (
                    <button
                      aria-label={`Delete ${testName(kind)} of ${formatDate(test.day)}`}
                      onClick={() => setAsking(test.id)}
                      className="-my-1 -mr-3 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-track"
                    >
                      <X size={18} />
                    </button>
                  )}
                </div>
                {test.id && asking === test.id && (
                  <div className="mt-2 flex gap-3">
                    <button
                      onClick={async () => {
                        await run(() => deleteTest(test.id!), "Test deleted");
                        setAsking(null);
                      }}
                      className="button button-danger"
                    >
                      Delete it
                    </button>
                    <button
                      onClick={() => setAsking(null)}
                      className="button"
                    >
                      Keep it
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {!all && ofKind.length > SHOWN && (
            <button onClick={() => setAll(true)} className="link">
              Show all {ofKind.length}
            </button>
          )}
        </>
      )}
    </section>
  );
}
