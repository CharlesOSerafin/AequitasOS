"use client";

import { useState } from "react";
import AppCheck from "@/components/AppCheck";
import { useAppData } from "@/components/AppData";
import { toDateString } from "@/lib/training";

const KEY_PAGE = "https://connect.garmin.com/app/settings/personalApiToken";

function aYearAgo() {
  const date = new Date();
  date.setFullYear(date.getFullYear() - 1);
  return toDateString(date);
}

function ConnectForm({ onDone }: { onDone: () => void }) {
  const { today, connectToGarmin } = useAppData();
  const [apiKey, setApiKey] = useState("");
  const [startDate, setStartDate] = useState(aYearAgo);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const connected = await connectToGarmin(apiKey, startDate);
    setSaving(false);
    if (connected) onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
      <ol className="list-decimal space-y-1 pl-5 sm:col-span-2">
        <li>
          On the computer that runs the app, open{" "}
          <a href={KEY_PAGE} target="_blank" rel="noreferrer" className="underline">
            Personal API Key
          </a>{" "}
          in Garmin Connect and log in.
        </li>
        <li>
          Create a key that lasts one year, and copy it. Garmin shows it only
          once.
        </li>
        <li>Paste it here. Treat it like a password.</li>
      </ol>

      <label className="field-label">
        <span>Garmin key</span>
        <input
          className="field"
          type="password"
          autoComplete="off"
          required
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
        />
      </label>

      <label className="field-label">
        <span>Bring in workouts from</span>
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

// Connects Garmin, and shows how the last sync went.
export default function GarminCard() {
  const { garmin, syncGarminNow, disconnectFromGarmin } = useAppData();
  const [syncing, setSyncing] = useState(false);
  const [replacingKey, setReplacingKey] = useState(false);

  if (!garmin) return <AppCheck title="Garmin" />;

  if (!garmin.connected) {
    return (
      <details className="card card-wide p-4 sm:p-6">
        <summary className="cursor-pointer text-lg font-bold">
          Connect Garmin
        </summary>
        <div className="mt-4">
          <ConnectForm onDone={() => setReplacingKey(false)} />
        </div>
      </details>
    );
  }

  return (
    <section className="card card-wide space-y-4 p-4 sm:p-6">
      <div>
        <h2 className="text-lg font-bold">Garmin</h2>
        <p className="text-sm text-muted">
          New workouts show up here while the app is open.
          {garmin.last_synced_at &&
            ` Last checked ${new Date(garmin.last_synced_at).toLocaleString(
              undefined,
              { dateStyle: "medium", timeStyle: "short" }
            )}.`}
        </p>
      </div>

      {garmin.error && <p className="text-danger">{garmin.error}</p>}

      {replacingKey && <ConnectForm onDone={() => setReplacingKey(false)} />}

      <div className="flex flex-wrap gap-3">
        <button
          disabled={syncing}
          onClick={async () => {
            setSyncing(true);
            await syncGarminNow();
            setSyncing(false);
          }}
          className="button"
        >
          {syncing ? "Checking…" : "Check now"}
        </button>
        <button
          onClick={() => setReplacingKey(!replacingKey)}
          className="button button-quiet"
        >
          {replacingKey ? "Keep current key" : "Replace key"}
        </button>
        <button
          onClick={disconnectFromGarmin}
          className="button button-quiet button-danger"
        >
          Disconnect
        </button>
      </div>
    </section>
  );
}
