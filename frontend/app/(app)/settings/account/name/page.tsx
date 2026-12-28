"use client";

import { useState } from "react";
import { useAppData } from "@/components/AppData";
import AccountScreen from "@/components/settings/AccountScreen";
import { Outcome, useAction } from "@/components/settings/forms";
import { updateAccount } from "@/lib/api";

export default function NamePage() {
  const { user, updateUser } = useAppData();
  const { busy, error, done, run } = useAction();
  const [firstName, setFirstName] = useState(user?.first_name ?? "");
  const [lastName, setLastName] = useState(user?.last_name ?? "");

  return (
    <AccountScreen title="Name">
      <form
        className="grid grid-cols-2 gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            updateUser(
              await updateAccount({ first_name: firstName, last_name: lastName })
            );
            return "Name saved.";
          });
        }}
      >
        <label className="field-label">
          <span>First name</span>
          <input
            className="field"
            autoComplete="given-name"
            maxLength={100}
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
          />
        </label>
        <label className="field-label">
          <span>Last name</span>
          <input
            className="field"
            autoComplete="family-name"
            maxLength={100}
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
          />
        </label>
        <div className="col-span-2 space-y-3">
          <button disabled={busy} className="button button-primary">
            {busy ? "Saving…" : "Save name"}
          </button>
          <Outcome error={error} done={done} />
        </div>
      </form>
    </AccountScreen>
  );
}
