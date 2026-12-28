import { useAppData } from "@/components/AppData";
import { fromMeters, unitFor } from "@/lib/units";
import { formatDate } from "@/lib/training";
import type { Goal } from "@/lib/types";

// A goal's title, numbers and progress bar. `action` goes in the corner.
export default function GoalProgress({
  goal,
  action,
}: {
  goal: Goal;
  action?: React.ReactNode;
}) {
  const { preferences } = useAppData();
  // Auto-tracked distance is in meters. Other goals keep the unit they have.
  const distanceUnit =
    goal.tracking === "auto" && goal.goal_type === "distance"
      ? unitFor(goal.workout_type, preferences)
      : null;
  const show = (value: number, digits: number) =>
    (distanceUnit ? fromMeters(value, distanceUnit) : value).toLocaleString(
      undefined,
      { maximumFractionDigits: digits }
    );

  const percent =
    goal.target_value > 0
      ? Math.min((goal.current_value / goal.target_value) * 100, 100)
      : 0;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        <h3 className="min-w-0 flex-1 font-bold break-words">{goal.title}</h3>
        {percent >= 100 ? (
          <span className="pill shrink-0 bg-success-surface text-success">
            Reached
          </span>
        ) : (
          <span className="font-bold tabular-nums">{percent.toFixed(0)}%</span>
        )}
        {action}
      </div>

      <div
        role="progressbar"
        aria-label={goal.title}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(percent)}
        className="h-2 w-full overflow-hidden rounded-full bg-track"
      >
        <div className="h-full rounded-full bg-good" style={{ width: `${percent}%` }} />
      </div>

      <p className="flex flex-wrap justify-between gap-x-4 text-sm text-muted">
        <span>
          <span className="font-semibold text-foreground tabular-nums">
            {show(goal.current_value, 1)}
          </span>{" "}
          of {show(goal.target_value, 3)} {distanceUnit ?? goal.unit}
        </span>
        {goal.tracking === "auto" && (
          <span>
            {goal.workout_type
              ? goal.workout_type[0].toUpperCase() + goal.workout_type.slice(1)
              : "All workouts"}
            {goal.start_date && ` since ${formatDate(goal.start_date)}`}
          </span>
        )}
      </p>
    </div>
  );
}
