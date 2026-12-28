"use client";

import { useState } from "react";
import { useAppData } from "@/components/AppData";

// Stands in for a connected app's section until its status has loaded.
export default function AppCheck({ title }: { title: string }) {
  const { appCheckFailed, retryAppCheck } = useAppData();
  const [trying, setTrying] = useState(false);
  const failed = appCheckFailed && !trying;

  return (
    <section className="card card-wide space-y-4 p-4 sm:p-6">
      <div>
        <h2 className="text-lg font-bold">{title}</h2>
        <p className={failed ? "text-danger" : "text-muted"}>
          {failed ? "Couldn't check whether this is connected." : "Checking…"}
        </p>
      </div>
      {failed && (
        <button
          onClick={async () => {
            setTrying(true);
            await retryAppCheck();
            setTrying(false);
          }}
          className="button"
        >
          Try again
        </button>
      )}
    </section>
  );
}
