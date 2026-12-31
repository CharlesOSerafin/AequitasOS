import Link from "next/link";
import { useAppData } from "@/components/AppData";
import { sessionsOn } from "@/components/plan/DaySessions";
import { typeColor } from "@/components/WorkoutIcon";
import { addDays, formatDate } from "@/lib/training";
import type { PlanWeek } from "@/lib/types";

const LETTERS = ["M", "T", "W", "T", "F", "S", "S"];

// The seven days of a week. A dot is a session, filled in once it's done.
// Each day opens in the plan.
export default function WeekStrip({ plan }: { plan: PlanWeek }) {
  const { workouts, today } = useAppData();

  return (
    <nav aria-label="This week" className="card card-wide grid grid-cols-7 px-2 py-1">
      {LETTERS.map((letter, n) => {
        const day = addDays(plan.week_start, n);
        const { events, team, planned, logged } = sessionsOn(plan, day, workouts);
        const marks = [
          ...events.map((e) => ({ type: e.sport, done: e.workout_id !== null })),
          ...[...team, ...planned]
            .filter((s) => s.workout_type !== "off")
            .map((s) => ({ type: s.workout_type, done: s.workout_id !== null })),
          ...logged.map((w) => ({ type: w.workout_type, done: true })),
        ];
        const done = marks.filter((mark) => mark.done).length;
        const isToday = day === today;

        return (
          <Link
            key={day}
            href={`/plan?day=${day}`}
            aria-label={`${formatDate(day)}, ${
              marks.length ? `${done} of ${marks.length} done` : "nothing planned"
            }`}
            aria-current={isToday ? "date" : undefined}
            className="flex min-h-16 flex-col items-center gap-1 rounded-lg py-2 hover:bg-track"
          >
            <span className="text-xs text-muted">{letter}</span>
            <span
              className={`flex size-8 items-center justify-center rounded-full font-semibold tabular-nums ${
                isToday ? "bg-primary text-on-primary" : ""
              }`}
            >
              {Number(day.slice(8))}
            </span>
            <span className="flex h-1.5 gap-0.5">
              {marks.slice(0, 3).map((mark, index) => {
                const color = typeColor(mark.type);
                return (
                  <span
                    key={index}
                    className="size-1.5 rounded-full border"
                    style={{
                      borderColor: color,
                      background: mark.done ? color : "transparent",
                    }}
                  />
                );
              })}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
