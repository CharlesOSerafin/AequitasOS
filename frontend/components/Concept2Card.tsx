"use client";

import { useState } from "react";
import AppCheck from "@/components/AppCheck";
import { useAppData } from "@/components/AppData";
import { toDateString } from "@/lib/training";

function aYearAgo() {
  const date = new Date();
  date.setFullYear(date.getFullYear() - 1);
  return toDateString(date);
}

function ConnectForm() {
  const { today, connectToConcept2 } = useAppData();
  const [token, setToken] = useState("");
  const [startDate, setStartDate] = useState(aYearAgo);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    await connectToConcept2(token, startDate);
    setSaving(false);
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
      <ol className="list-decimal space-y-1 pl-5 sm:col-span-2">
        <li>
          Log in to{" "}
          <a
            href="https://log.concept2.com"
            target="_blank"
            rel="noreferrer"
            className="underline"
          >
            log.concept2.com
          </a>{" "}
          and open Edit Profile, then Applications.
        </li>
        <li>Under Concept2 Logbook API, create a token and copy it.</li>
        <li>
          Paste it here, on the computer that runs the app. Treat it like a
          password.
        </li>
      </ol>

      <label className="field-label">
        <span>Concept2 token</span>
        <input
          className="field"
          type="password"
          autoComplete="off"
          required
          value={token}
          onChange={(e) => setToken(e.target.value)}
        />
      </label>

      <label className="field-label">
        <span>Bring in rows from</span>
        <input
          className="field"
          type="date"
          required
          max={today || undefined}
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
        />
      </label>

      <button disabled={saving} className="button button-primary sm:col-span-2">
        {saving ? "Connecting…" : "Connect"}
      </button>
    </form>
  );
}

// Connects the Concept2 Logbook, and shows how the last sync went.
export default function Concept2Card() {
  const { concept2, syncNow, setWeightClass, disconnectFromConcept2 } =
    useAppData();
  const [syncing, setSyncing] = useState(false);

  if (!concept2) return <AppCheck title="Concept2 Logbook" />;

  if (!concept2.connected) {
    return (
      <details className="card card-wide p-4 sm:p-6">
        <summary className="cursor-pointer text-lg font-bold">
          Connect your Concept2 Logbook
        </summary>
        <div className="mt-4">
          <ConnectForm />
        </div>
      </details>
    );
  }

  return (
    <section className="card card-wide space-y-4 p-4 sm:p-6">
      <div>
        <h3 className="text-lg font-bold">Concept2 Logbook</h3>
        <p className="text-sm text-muted">
          New rows show up in your workouts while the app is open.
          {concept2.last_synced_at &&
            ` Last checked ${new Date(concept2.last_synced_at).toLocaleString(
              undefined,
              { dateStyle: "medium", timeStyle: "short" }
            )}.`}
        </p>
      </div>

      {concept2.error && <p className="text-danger">{concept2.error}</p>}

      {concept2.sending_allowed && (
        <label className="field-label">
          <span>Send rows I log here to Concept2</span>
          <select
            className="field"
            value={concept2.weight_class ?? ""}
            onChange={(e) =>
              setWeightClass((e.target.value || null) as "H" | "L" | null)
            }
          >
            <option value="">Off</option>
            <option value="H">On, as a heavyweight</option>
            <option value="L">On, as a lightweight</option>
          </select>
        </label>
      )}

      <div className="flex flex-wrap gap-3">
        <button
          disabled={syncing}
          onClick={async () => {
            setSyncing(true);
            await syncNow();
            setSyncing(false);
          }}
          className="button"
        >
          {syncing ? "Checking…" : "Check now"}
        </button>
        <button
          onClick={disconnectFromConcept2}
          className="button button-quiet button-danger"
        >
          Disconnect
        </button>
      </div>
    </section>
  );
}
