"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAppData } from "@/components/AppData";
import AccountScreen from "@/components/settings/AccountScreen";
import { Outcome, PasswordField, useAction } from "@/components/settings/forms";
import { deleteAccount } from "@/lib/api";
import { saveDraft } from "@/lib/draft";
import { clearLast } from "@/lib/lastLoaded";

export default function DeletePage() {
  const router = useRouter();
  const { user, workouts, goals } = useAppData();
  const { busy, error, run } = useAction();
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState("");

  return (
    <AccountScreen title="Delete account">
      <p className="text-muted">
        This deletes your account, {workouts.length}{" "}
        {workouts.length === 1 ? "workout" : "workouts"} and {goals.length}{" "}
        {goals.length === 1 ? "goal" : "goals"} for good. Nothing changes in the
        apps you connected.
      </p>

      {confirming ? (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await deleteAccount({ current_password: password });
              if (user) saveDraft(user.email, null);
              clearLast();
              router.push("/");
              return "";
            });
          }}
        >
          <PasswordField
            label="Enter your password to confirm"
            value={password}
            onChange={setPassword}
          />
          <div className="flex flex-wrap gap-3">
            <button
              disabled={busy}
              className="button button-danger border-danger"
            >
              {busy ? "Deleting…" : "Delete everything"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setPassword("");
                setConfirming(false);
              }}
              className="button button-quiet"
            >
              Keep my account
            </button>
          </div>
          <Outcome error={error} done="" />
        </form>
      ) : (
        <button
          onClick={() => setConfirming(true)}
          className="button button-danger"
        >
          Delete my account
        </button>
      )}
    </AccountScreen>
  );
}
