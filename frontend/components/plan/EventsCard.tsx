"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { errorMessage, isLoggedOut, useAppData } from "@/components/AppData";
import EventForm from "@/components/plan/EventForm";
import { addEvent, getEvents } from "@/lib/api";
import { formatDate } from "@/lib/training";
import { formatDistance, formatTime, unitFor } from "@/lib/units";
import type { PlanEvent } from "@/lib/types";

function countdown(day: string, today: string): string {
  const days = Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);
  if (days === 0) return "today";
  if (days < 14) return `in ${days} ${days === 1 ? "day" : "days"}`;
  return `in ${Math.floor(days / 7)} weeks`;
}

// What's coming up, and the form to add to it. Tapping one opens its day in
// the plan, where it can be changed.
export default function EventsCard() {
  const router = useRouter();
  const { today, preferences, notify } = useAppData();
  const [adding, setAdding] = useState(false);
  const [events, setEvents] = useState<PlanEvent[] | null>(null);
  const [error, setError] = useState("");

  function fail(err: unknown) {
    if (isLoggedOut(err)) router.push("/login");
    else setError(errorMessage(err));
  }

  useEffect(() => {
    let current = true;
    getEvents()
      .then((found) => current && setEvents(found))
      .catch((err) => {
        if (!current) return;
        if (isLoggedOut(err)) router.push("/login");
        else setError(errorMessage(err));
      });
    return () => {
      current = false;
    };
  }, [router]);

  const ahead = (events ?? []).filter((event) => event.event_date >= today);

  return (
    <section className="card card-wide space-y-2 p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-bold">Races and events</h2>
        {!adding && (
          <button
            onClick={() => setAdding(true)}
            className="-my-2 min-h-11 cursor-pointer text-sm font-semibold text-primary"
          >
            Add event
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      {adding && (
        <EventForm
          day={today}
          onCancel={() => setAdding(false)}
          onSave={async (data) => {
            setError("");
            try {
              await addEvent(data);
              setEvents(await getEvents());
              setAdding(false);
              notify("Event saved");
              return true;
            } catch (err) {
              fail(err);
              return false;
            }
          }}
        />
      )}
      {ahead.length > 0 ? (
        <ul className="divide-y divide-line">
          {ahead.map((event) => (
            <li key={event.id}>
              <Link
                href={`/plan?day=${event.event_date}`}
                className="block py-2"
              >
                <span className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 font-semibold break-words">
                    {event.title}
                  </span>
                  <span className="shrink-0 text-sm text-muted">
                    {formatDate(event.event_date)},{" "}
                    {countdown(event.event_date, today)}
                  </span>
                </span>
                <span className="block text-sm text-muted empty:hidden">
                  {[
                    event.distance_meters &&
                      formatDistance(
                        event.distance_meters,
                        unitFor(event.sport, preferences)
                      ),
                    event.target_minutes &&
                      `goal ${formatTime(event.target_minutes)}`,
                    event.predicted_minutes &&
                      `your best workouts point to about ${formatTime(event.predicted_minutes)}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        events &&
        !adding && (
          <p className="text-sm text-muted">
            Add one and the weeks before it are planned toward it.
          </p>
        )
      )}
    </section>
  );
}
