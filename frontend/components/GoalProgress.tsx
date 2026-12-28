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
      <div>
        <h3 className="font-semibold break-words">{goal.title}</h3>
        <p className="text-sm text-muted">
          {goal.tracking === "auto"
            ? `Counts ${goal.workout_type || "all"} workouts${
                goal.start_date ? ` since ${formatDate(goal.start_date)}` : ""
              }`
            : "Updated by hand"}
        </p>
      </div>

      <div
        role="progressbar"
        aria-label={goal.title}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(percent)}
        className="h-3 w-full overflow-hidden rounded-full bg-track"
      >
        <div className="h-3 rounded-full bg-chart" style={{ width: `${percent}%` }} />
      </div>

      <p className="flex flex-wrap justify-between gap-x-4 text-sm">
        <span>
          {Number(goal.current_value.toFixed(1)).toLocaleString()} of{" "}
          {goal.target_value.toLocaleString()} {goal.unit}
        </span>
        <span className="text-muted">{percent.toFixed(1)}%</span>
      </p>
    </div>
  );
}
