import { formatDate } from "@/lib/training";
import type { Goal } from "@/lib/types";

// A goal's title, numbers and progress bar.
export default function GoalProgress({ goal }: { goal: Goal }) {
  const percent =
    goal.target_value > 0
      ? Math.min((goal.current_value / goal.target_value) * 100, 100)
      : 0;

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="font-bold break-words">{goal.title}</h3>
          <p className="text-sm text-muted">
            {goal.tracking === "auto"
              ? `Counts ${goal.workout_type || "all"} workouts${
                  goal.start_date ? ` since ${formatDate(goal.start_date)}` : ""
                }`
              : "Updated by hand"}
          </p>
        </div>
        {percent >= 100 && (
          <span className="pill shrink-0 bg-success-surface text-success">
            Reached
          </span>
        )}
      </div>

      <p className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span className="text-sm text-muted">
          <span className="text-2xl font-bold text-foreground tabular-nums">
            {Number(goal.current_value.toFixed(1)).toLocaleString()}
          </span>{" "}
          of {goal.target_value.toLocaleString()} {goal.unit}
        </span>
        <span className="font-semibold tabular-nums">{percent.toFixed(1)}%</span>
      </p>

      <div
        role="progressbar"
        aria-label={goal.title}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(percent)}
        className="h-2.5 w-full overflow-hidden rounded-full bg-track"
      >
        <div className="h-full rounded-full bg-good" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
