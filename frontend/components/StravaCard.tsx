"use client";

import { useState } from "react";
import { useAppData } from "@/components/AppData";
import { Outcome, useAction } from "@/components/settings/forms";
import { importStrava, previewStrava } from "@/lib/api";
import { readActivityList } from "@/lib/stravaFile";
import { formatDate } from "@/lib/training";
import { formatDistance, formatDuration, unitFor, workoutSpeed } from "@/lib/units";
import type { Preferences, StravaItem, StravaReview } from "@/lib/types";

const HELP_PAGE =
  "https://support.strava.com/en-us/articles/15401919-exporting-your-data-and-bulk-export";

function count(number: number, thing: string) {
  return `${number.toLocaleString()} ${thing}${number === 1 ? "" : "s"}`;
}

function describe(
  type: string,
  workout: { duration_minutes: number; distance_meters: number | null },
  preferences: Preferences
) {
  return [
    workout.distance_meters &&
      formatDistance(workout.distance_meters, unitFor(type, preferences)),
    formatDuration(workout.duration_minutes),
    workoutSpeed({ workout_type: type, ...workout }, preferences)?.value,
  ]
    .filter(Boolean)
    .join(", ");
}

// Why the app can't tell what to do with an activity.
function explain(item: StravaItem, preferences: Preferences) {
  const { workout, workout_type: type } = item;
  const other = workout && describe(type, workout, preferences);

  return item.reasons
    .map((reason) => {
      switch (reason) {
        case "same_day":
          return `You already have ${type} that day: ${other}.`;
        case "next_day":
          return `You have nearly the same on ${formatDate(workout!.workout_date)}: ${other}.`;
        case "repeated":
          return "It looks like another entry in this file.";
        case "too_fast":
          return "That's faster than anyone can go, so the time or distance is probably wrong. If you add it, its pace won't count in RPE estimates.";
      }
    })
    .join(" ");
}

function Items({
  items,
  chosen,
  onToggle,
}: {
  items: StravaItem[];
  // Left out for a list that's only to look at.
  chosen?: Set<number>;
  onToggle?: (id: number) => void;
}) {
  const { preferences } = useAppData();

  return (
    <ul className="max-h-96 divide-y divide-line overflow-y-auto rounded-lg bg-track">
      {items.map((item) => {
        const text = (
          <span className="min-w-0 flex-1 text-sm">
            <span className="block font-semibold break-words">
              {item.name || item.workout_type}
            </span>
            <span className="block text-muted">
              <span className="capitalize">{item.workout_type}</span>
              {` · ${formatDate(item.workout_date)} · `}
              {describe(item.workout_type, item, preferences)}
            </span>
            {item.reasons.length > 0 && (
              <span className="block">{explain(item, preferences)}</span>
            )}
          </span>
        );

        return (
          <li key={item.activity_id}>
            {chosen && onToggle ? (
              <label className="flex min-h-11 cursor-pointer items-start gap-3 px-3 py-2">
                <input
                  type="checkbox"
                  className="mt-0.5 size-5 shrink-0"
                  checked={chosen.has(item.activity_id)}
                  onChange={() => onToggle(item.activity_id)}
                />
                {text}
              </label>
            ) : (
              <div className="flex px-3 py-2">{text}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Review({
  review,
  busy,
  onImport,
  onCancel,
}: {
  review: StravaReview;
  busy: boolean;
  onImport: (ids: number[]) => void;
  onCancel: () => void;
}) {
  // Newest first, like the history.
  const [items] = useState(() => [...review.items].reverse());
  const fresh = items.filter((item) => item.status === "new");
  const unclear = items.filter((item) => item.status === "unclear");
  const here = items.filter((item) => item.status === "here");

  const [chosen, setChosen] = useState(
    () => new Set(fresh.map((item) => item.activity_id))
  );

  function toggle(id: number) {
    const next = new Set(chosen);
    if (!next.delete(id)) next.add(id);
    setChosen(next);
  }

  const leftOut = Object.entries(review.left_out).sort((a, b) => b[1] - a[1]);

  return (
    <div className="space-y-4">
      <p>Nothing is saved yet. This is what&apos;s in the file.</p>

      {fresh.length > 0 && (
        <details>
          <summary className="cursor-pointer font-bold">
            {count(fresh.length, "new workout")}
          </summary>
          <div className="mt-2">
            <Items items={fresh} chosen={chosen} onToggle={toggle} />
          </div>
        </details>
      )}
      {fresh.length === 0 && <p className="font-bold">No new workouts</p>}

      {unclear.length > 0 && (
        <div className="space-y-2">
          <h4 className="font-bold">{unclear.length} unclear</h4>
          <p className="text-sm text-muted">
            These are left out unless you tick them.
          </p>
          <Items items={unclear} chosen={chosen} onToggle={toggle} />
        </div>
      )}

      {here.length > 0 && (
        <details>
          <summary className="cursor-pointer font-bold">
            {here.length.toLocaleString()} already here
          </summary>
          <div className="mt-2">
            <Items items={here} />
          </div>
        </details>
      )}

      {(leftOut.length > 0 || review.unreadable > 0) && (
        <p className="text-sm text-muted">
          {leftOut.length > 0 &&
            `The app doesn't log these types: ${leftOut
              .map(([type, number]) => `${type} (${number})`)
              .join(", ")}. `}
          {review.unreadable > 0 &&
            `${count(review.unreadable, "entry").replace("entrys", "entries")} had no usable time or date.`}
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <button
          disabled={busy || chosen.size === 0}
          onClick={() => onImport([...chosen])}
          className="button button-primary"
        >
          {busy ? "Importing…" : `Import ${count(chosen.size, "workout")}`}
        </button>
        <button
          disabled={busy}
          onClick={onCancel}
          className="button button-quiet"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

// Adds older workouts from the file Strava gives people of their own data.
export default function StravaCard() {
  const { refresh } = useAppData();
  const { busy, error, done, run } = useAction();
  const [list, setList] = useState("");
  const [review, setReview] = useState<StravaReview | null>(null);

  function open(file: File) {
    run(async () => {
      const text = await readActivityList(file);
      setReview(await previewStrava(text));
      setList(text);
      return "";
    });
  }

  function save(ids: number[]) {
    run(async () => {
      const { added } = await importStrava(list, ids);
      setReview(null);
      setList("");
      await refresh();
      return `Added ${count(added, "workout")}. You can delete Strava's file now.`;
    });
  }

  return (
    <section className="card card-wide space-y-3 p-4">
      <h3 className="font-bold">Import from Strava</h3>

      {review ? (
        <Review
          review={review}
          busy={busy}
          onImport={save}
          onCancel={() => setReview(null)}
        />
      ) : (
        <>
          <p className="text-sm text-muted">
            Adds older workouts from a copy of your Strava data. You see what
            would be added before anything is saved.
          </p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>
              On Strava&apos;s website, open Settings, then My Account. Under
              &quot;Download your account&quot;, choose Get Started, then
              Request download.{" "}
              <a
                href={HELP_PAGE}
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                Strava&apos;s steps
              </a>
            </li>
            <li>
              Download the file from the email Strava sends, which can take a
              few hours.
            </li>
            <li>
              Pick it here. The app reads only its list of activities, not your
              messages, photos or routes.
            </li>
          </ol>
          <label className="field-label">
            <span>Strava file (the zip, or activities.csv from inside it)</span>
            <input
              className="field"
              type="file"
              accept=".zip,.csv"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                // So that picking the same file again counts as a change.
                e.target.value = "";
                if (file) open(file);
              }}
            />
          </label>
          {busy && <p role="status">Reading the file…</p>}
        </>
      )}

      <Outcome error={error} done={done} />
    </section>
  );
}
