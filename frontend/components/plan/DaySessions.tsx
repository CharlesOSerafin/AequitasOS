"use client";

import { useAppData } from "@/components/AppData";
import { EventRow, LoggedRow, PlannedRow, TeamRow } from "@/components/plan/PlanRows";
import {
  deleteEvent,
  deleteTeamSession,
  dropPlanned,
  updateEvent,
  updatePlanned,
  updateTeamSession,
} from "@/lib/api";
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
  run,
}: {
  plan: PlanWeek;
  day: string;
  // Makes a change, then loads the plan again.
  run: (action: () => Promise<unknown>) => Promise<boolean>;
}) {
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
          {team.map((session) => (
            <TeamRow
              key={`team ${session.id}`}
              session={session}
              onSave={(data) => run(() => updateTeamSession(session.id, data))}
              onDelete={() => run(() => deleteTeamSession(session.id))}
            />
          ))}
          {planned.map((workout) => (
            <PlannedRow
              key={`planned ${workout.id}`}
              workout={workout}
              week={plan.week_start}
              onChange={(data) => run(() => updatePlanned(workout.id, data))}
              onDrop={() => run(() => dropPlanned(workout.id))}
            />
          ))}
          {logged.map((workout) => (
            <LoggedRow key={`logged ${workout.id}`} workout={workout} />
          ))}
        </ul>
      )}
    </div>
  );
}
