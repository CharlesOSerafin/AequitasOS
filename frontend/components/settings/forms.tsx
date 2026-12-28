"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { errorMessage, isLoggedOut } from "@/components/AppData";

// Runs one screen's API calls and keeps the outcome, so that it can show
// next to the button that was pressed.
export function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  // `action` returns the message to show when it worked.
  async function run(action: () => Promise<string>) {
    setBusy(true);
    setError("");
    setDone("");

    try {
      setDone(await action());
    } catch (err) {
      if (isLoggedOut(err)) router.push("/login");
      else setError(errorMessage(err));
    }

    setBusy(false);
  }

  return { busy, error, done, run };
}

export function Outcome({ error, done }: { error: string; done: string }) {
  if (error) {
    return (
      <p role="alert" className="text-danger">
        {error}
      </p>
    );
  }
  if (done) {
    return (
      <p role="status" className="text-success">
        {done}
      </p>
    );
  }
  return null;
}

export function PasswordField({
  label,
  isNew = false,
  value,
  onChange,
}: {
  label: string;
  isNew?: boolean;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="field-label">
      <span>{label}</span>
      <input
        className="field"
        type="password"
        required
        minLength={isNew ? 8 : undefined}
        maxLength={128}
        autoComplete={isNew ? "new-password" : "current-password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
