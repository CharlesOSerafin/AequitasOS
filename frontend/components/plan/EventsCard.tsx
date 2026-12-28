"use client";

import { useState } from "react";
import { useAppData } from "@/components/AppData";
import EventForm from "@/components/plan/EventForm";
import { formatDate } from "@/lib/training";
import type { PlanEvent, PlanEventInput } from "@/lib/types";

function countdown(day: string, today: string): string {
  const days = Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);
  if (days === 0) return "today";
  if (days < 14) return `in ${days} ${days === 1 ? "day" : "days"}`;
  return `in ${Math.floor(days / 7)} weeks`;
}

// What's coming up, and the form to add to it.
export default function EventsCard({
  events,
  day,
  onSelect,
  onAdd,
}: {
  events: PlanEvent[];
  day: string;
  onSelect: (day: string) => void;
  onAdd: (data: PlanEventInput) => Promise<boolean>;
}) {
  const { today } = useAppData();
  const [adding, setAdding] = useState(false);
  const ahead = events.filter((event) => event.event_date >= today);

  return (
    <section className="card card-wide space-y-2 p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-bold">Races and events</h3>
        {!adding && (
          <button
            onClick={() => setAdding(true)}
            className="-my-2 min-h-11 cursor-pointer text-sm font-semibold text-primary"
          >
            Add event
          </button>
        )}
      </div>
      {adding && (
        <EventForm
          day={day}
          onCancel={() => setAdding(false)}
          onSave={async (data) => {
            const saved = await onAdd(data);
            if (saved) {
              setAdding(false);
              onSelect(data.event_date);
            }
            return saved;
          }}
        />
      )}
      {ahead.length > 0 ? (
        <ul className="divide-y divide-line">
          {ahead.map((event) => (
            <li key={event.id}>
              <button
                onClick={() => onSelect(event.event_date)}
                className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 py-2 text-left"
              >
                <span className="min-w-0 font-semibold break-words">
                  {event.title}
                </span>
                <span className="shrink-0 text-sm text-muted">
                  {formatDate(event.event_date)}, {countdown(event.event_date, today)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        !adding && (
          <p className="text-sm text-muted">
            Add one and the weeks before it are planned toward it.
          </p>
        )
      )}
    </section>
  );
}
