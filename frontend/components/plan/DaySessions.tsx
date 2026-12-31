"use client";

import { useAppData } from "@/components/AppData";
import { EventRow, LoggedRow, PlannedRow, TeamRow } from "@/components/plan/PlanRows";
import type { Plans } from "@/components/plan/usePlans";
import {
  deleteEvent,
  deleteTeamSession,
  updateEvent,
  updateTeamSession,
} from "@/lib/api";
import { byStart } from "@/lib/today";
import { formatDate } from "@/lib/training";
import type { PlanWeek, Workout } from "@/lib/types";

// What a day holds, with logged workouts that weren't planned on their own.
export function sessionsOn(plan: PlanWeek, day: string, workouts: Workout[]) {
  const matched = new Set(
    [...plan.events, ...plan.team, ...plan.workouts].map((s) => s.workout_id)
  );
  return {
    events: plan.events.filter((e) => e.event_date === day),
    team: plan.team.filter((s) => s.session_date === day),
    planned: plan.workouts.filter((w) => w.planned_date === day),
    logged: workouts.filter(
      (w) => w.workout_date === day && !matched.has(w.id)
    ),
  };
}

export default function DaySessions({
  plan,
  day,
  plans,
}: {
  plan: PlanWeek;
  day: string;
  plans: Plans;
}) {
  const { run } = plans;
  const { workouts, today } = useAppData();
  const { events, team, planned, logged } = sessionsOn(plan, day, workouts);
  const empty =
    events.length + team.length + planned.length + logged.length === 0;

  return (
    <div className="space-y-1.5">
      <h3
        className={`text-sm font-semibold ${day === today ? "text-primary" : "text-muted"}`}
      >
        {day === today ? "Today, " : ""}
        {formatDate(day)}
        {empty && (
          <span className="font-normal text-muted">
            {plan.planned && day >= today ? " · Rest" : " · Nothing planned"}
          </span>
        )}
      </h3>
      {!empty && (
        <ul className="card card-wide divide-y divide-line overflow-hidden">
          {events.map((event) => (
            <EventRow
              key={`event ${event.id}`}
              event={event}
              onSave={(data) => run(() => updateEvent(event.id, data))}
              onDelete={() => run(() => deleteEvent(event.id))}
            />
          ))}
          {[
            ...team.map((session) => ({
              start: session.start_time,
              row: (
                <TeamRow
                  key={`team ${session.id}`}
                  session={session}
                  onSave={(data) =>
                    run(() => updateTeamSession(session.id, data))
                  }
                  onDelete={() => run(() => deleteTeamSession(session.id))}
                />
              ),
            })),
            ...planned.map((workout) => ({
              start: workout.start_time,
              row: (
                <PlannedRow
                  key={`planned ${workout.id}`}
                  workout={workout}
                  plan={plan}
                  plans={plans}
                />
              ),
            })),
          ]
            .sort((a, b) => byStart(a.start, b.start))
            .map(({ row }) => row)}
          {logged.map((workout) => (
            <LoggedRow key={`logged ${workout.id}`} workout={workout} />
          ))}
        </ul>
      )}
    </div>
  );
}
