"use client";

import { useState } from "react";
import { useAppData } from "@/components/AppData";
import AccountScreen from "@/components/settings/AccountScreen";
import { Outcome, PasswordField, useAction } from "@/components/settings/forms";
import { changeEmail } from "@/lib/api";

export default function EmailPage() {
  const { user, updateUser } = useAppData();
  const { busy, error, done, run } = useAction();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  return (
    <AccountScreen title="Email">
      <p className="break-words">
        You log in with <strong>{user?.email}</strong>.
      </p>
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            const saved = await changeEmail({
              email,
              current_password: password,
            });
            updateUser(saved);
            setEmail("");
            setPassword("");
            return `Email changed. Log in with ${saved.email} from now on.`;
          });
        }}
      >
        <label className="field-label">
          <span>New email</span>
          <input
            className="field"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <PasswordField
          label="Current password"
          value={password}
          onChange={setPassword}
        />
        <div className="space-y-3 sm:col-span-2">
          <button disabled={busy} className="button">
            {busy ? "Saving…" : "Change email"}
          </button>
          <Outcome error={error} done={done} />
        </div>
      </form>
    </AccountScreen>
  );
}
