"use client";

import AccountScreen from "@/components/settings/AccountScreen";
import { Outcome, useAction } from "@/components/settings/forms";
import { exportData } from "@/lib/api";
import { toDateString } from "@/lib/training";

export default function DataPage() {
  const { busy, error, done, run } = useAction();

  async function download() {
    const data = await exportData();
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: "application/json" })
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `aequitas-${toDateString(new Date())}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return "Your file is ready. Look in your downloads.";
  }

  return (
    <AccountScreen title="Download my data">
      <p className="text-muted">
        Download your workouts and goals as a JSON file. Use a browser on your
        computer, because the iPhone app can&apos;t save files.
      </p>
      <button disabled={busy} onClick={() => run(download)} className="button">
        {busy ? "Preparing…" : "Download my data"}
      </button>
      <Outcome error={error} done={done} />
    </AccountScreen>
  );
}
