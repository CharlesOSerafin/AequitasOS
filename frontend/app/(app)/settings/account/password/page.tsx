"use client";

import { useState } from "react";
import { useAppData } from "@/components/AppData";
import AccountScreen from "@/components/settings/AccountScreen";
import { Outcome, PasswordField, useAction } from "@/components/settings/forms";
import { changePassword } from "@/lib/api";

export default function PasswordPage() {
  const { user } = useAppData();
  const { busy, error, done, run } = useAction();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");

  return (
    <AccountScreen title="Password">
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            if (next !== repeat) {
              throw new Error("The two new passwords don't match.");
            }
            await changePassword({
              current_password: current,
              new_password: next,
            });
            setCurrent("");
            setNext("");
            setRepeat("");
            return "Password changed. Your other devices are logged out.";
          });
        }}
      >
        {/* Tells password managers which login to update. */}
        <input
          type="text"
          autoComplete="username"
          value={user?.email ?? ""}
          readOnly
          hidden
        />
        <div className="sm:col-span-2">
          <PasswordField
            label="Current password"
            value={current}
            onChange={setCurrent}
          />
        </div>
        <PasswordField
          label="New password (at least 8 characters)"
          isNew
          value={next}
          onChange={setNext}
        />
        <PasswordField
          label="New password again"
          isNew
          value={repeat}
          onChange={setRepeat}
        />
        <div className="space-y-3 sm:col-span-2">
          <button disabled={busy} className="button">
            {busy ? "Saving…" : "Change password"}
          </button>
          <Outcome error={error} done={done} />
        </div>
      </form>
    </AccountScreen>
  );
}
