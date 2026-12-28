"use client";

import { useAppData } from "@/components/AppData";
import { sessionsOn } from "@/components/plan/DaySessions";
import { typeColor } from "@/components/WorkoutIcon";
import { addDays, formatDate } from "@/lib/training";
import type { PlanWeek } from "@/lib/types";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export const KINDS = {
  easy: "Easy week",
  hard: "Hard week",
  medium: "Medium week",
  return: "Easing back in",
  taper: "Taper week",
  race: "Race week",
  recover: "Recovery week",
};

type Mark = { type: string; done: boolean };

// Full once it's done, and only an outline before that.
function Dot({ type, done }: Mark) {
  const color = typeColor(type);
  return (
    <span
      className="size-2.5 rounded-full border-2"
      style={{ borderColor: color, background: done ? color : "transparent" }}
    />
  );
}

// A month of weeks from Monday to Sunday, with a dot for every session.
export default function MonthGrid({
  weeks,
  month,
  selected,
  onSelect,
}: {
  weeks: PlanWeek[];
  // "YYYY-MM"
  month: string;
  selected: string;
  onSelect: (day: string) => void;
}) {
  const { workouts, today } = useAppData();
  const types = new Set<string>();

  const rows = weeks.map((plan) => ({
    plan,
    days: DAYS.map((_, n) => {
      const day = addDays(plan.week_start, n);
      const { events, team, planned, logged } = sessionsOn(plan, day, workouts);
      const marks: Mark[] = [
        ...[...team, ...planned]
          .filter((s) => s.workout_type !== "off")
          .map((s) => ({ type: s.workout_type, done: s.workout_id !== null })),
        ...logged.map((w) => ({ type: w.workout_type, done: true })),
      ];
      marks.forEach((mark) => types.add(mark.type));
      return { day, events, marks, off: team.some((s) => s.workout_type === "off") };
    }),
  }));

  return (
    <section className="card card-wide space-y-2 px-2 py-3 sm:p-4">
      <div
        aria-hidden="true"
        className="grid grid-cols-7 text-center text-xs font-semibold text-muted"
      >
        {DAYS.map((name) => (
          <span key={name}>{name}</span>
        ))}
      </div>

      {rows.map(({ plan, days }) => (
        <div key={plan.week_start} className="border-t border-line pt-1">
          {plan.kind && (
            <p className="px-1.5 text-xs font-semibold text-muted">
              {KINDS[plan.kind]}
            </p>
          )}
          <div className="grid grid-cols-7">
            {days.map(({ day, events, marks, off }) => (
              <button
                key={day}
                onClick={() => onSelect(day)}
                aria-pressed={day === selected}
                aria-label={`${[formatDate(day), ...events.map((e) => e.title)].join(", ")}, ${
                  marks.length > 0
                    ? marks
                        .map((m) => `${m.type}${m.done ? " done" : ""}`)
                        .join(", ")
                    : off
                      ? "day off"
                      : events.length > 0
                        ? "event"
                        : "nothing planned"
                }`}
                className={`flex min-h-14 min-w-0 cursor-pointer flex-col items-center gap-1 rounded-lg py-1 ${
                  day === selected ? "bg-track" : "hover:bg-track"
                } ${day.startsWith(month) ? "" : "opacity-50"}`}
              >
                <span
                  className={`flex size-7 items-center justify-center rounded-full text-sm tabular-nums ${
                    day === today ? "bg-primary font-bold text-on-primary" : ""
                  }`}
                >
                  {Number(day.slice(8))}
                </span>
                {events.length > 0 && (
                  <span className="text-xs leading-none font-bold text-primary">
                    Event
                  </span>
                )}
                <span className="flex max-w-full flex-wrap justify-center gap-0.5">
                  {marks.slice(0, 6).map((mark, index) => (
                    <Dot key={index} {...mark} />
                  ))}
                  {marks.length === 0 && events.length === 0 && off && (
                    <span className="text-xs text-muted">Off</span>
                  )}
                </span>
              </button>
            ))}
          </div>
        </div>
      ))}

      {types.size > 0 && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line px-1.5 pt-2 text-xs text-muted">
          {[...types].map((type) => (
            <span key={type} className="flex items-center gap-1 capitalize">
              <Dot type={type} done />
              {type}
            </span>
          ))}
          <span>An outline isn&apos;t done yet.</span>
        </p>
      )}
    </section>
  );
}
