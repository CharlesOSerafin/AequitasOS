"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { errorMessage, isLoggedOut, useAppData } from "@/components/AppData";
import Concept2Card from "@/components/Concept2Card";
import EffortSection from "@/components/EffortSection";
import GarminCard from "@/components/GarminCard";
import {
  changeEmail,
  changePassword,
  deleteAccount,
  exportData,
  logoutOtherDevices,
  updateAccount,
} from "@/lib/api";
import { saveDraft } from "@/lib/draft";
import { toDateString } from "@/lib/training";
import type { Preferences } from "@/lib/types";

// Runs one section's API calls and keeps the outcome, so that it can show
// next to the button that was pressed.
function useAction() {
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

function Outcome({ error, done }: { error: string; done: string }) {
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

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="card card-wide space-y-3 p-4">
      <h2 className="font-bold">{title}</h2>
      {children}
    </section>
  );
}

// One line of the account list, which opens to show the rest.
function Row({
  title,
  detail,
  children,
}: {
  title: string;
  detail?: string;
  children: React.ReactNode;
}) {
  return (
    <details className="group">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 [&::-webkit-details-marker]:hidden">
        <h2 className="shrink-0 font-bold">{title}</h2>
        <span className="min-w-0 flex-1 truncate text-right text-sm text-muted">
          {detail}
        </span>
        <svg
          viewBox="0 0 24 24"
          className="size-5 shrink-0 text-muted group-open:rotate-90"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M9 5l7 7-7 7" />
        </svg>
      </summary>
      <div className="space-y-3 px-4 pt-1 pb-4">{children}</div>
    </details>
  );
}

function PasswordField({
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

function ProfileSection() {
  const { user, updateUser } = useAppData();
  const { busy, error, done, run } = useAction();
  const [firstName, setFirstName] = useState(user?.first_name ?? "");
  const [lastName, setLastName] = useState(user?.last_name ?? "");

  return (
    <Section title="Profile">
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
    </Section>
  );
}

// Each preference, its choices and what it changes.
const PREFERENCES: {
  name: keyof Preferences;
  label: string;
  hint: string;
  options: [value: string, label: string][];
}[] = [
  {
    name: "distance_unit",
    label: "Distance",
    hint: "Rows are always in meters.",
    options: [
      ["km", "Kilometers"],
      ["mi", "Miles"],
    ],
  },
  {
    name: "weight_unit",
    label: "Weight",
    hint: "The unit new strength goals start with.",
    options: [
      ["kg", "Kilograms"],
      ["lb", "Pounds"],
    ],
  },
  {
    name: "rowing_display",
    label: "Rowing",
    hint: "Watts use Concept2's formula, so they only fit erg rows.",
    options: [
      ["pace", "Pace per 500 m"],
      ["watts", "Watts"],
    ],
  },
  {
    name: "running_display",
    label: "Running",
    hint: "Biking always shows speed.",
    options: [
      ["pace", "Pace"],
      ["speed", "Speed"],
    ],
  },
  {
    name: "week_start",
    label: "Week starts on",
    hint: "Used by the weekly charts.",
    options: [
      ["monday", "Monday"],
      ["sunday", "Sunday"],
    ],
  },
];

function PreferencesSection() {
  const { preferences, updateUser } = useAppData();
  const { busy, error, done, run } = useAction();
  const [changes, setChanges] = useState<Partial<Preferences>>({});

  return (
    <Section title="Preferences">
      <form
        className="grid grid-cols-2 gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            updateUser(await updateAccount(changes));
            setChanges({});
            return "Preferences saved.";
          });
        }}
      >
        {PREFERENCES.map(({ name, label, hint, options }) => (
          <label key={name} className="field-label">
            <span>{label}</span>
            <select
              className="field"
              value={changes[name] ?? preferences[name]}
              onChange={(e) =>
                setChanges({ ...changes, [name]: e.target.value })
              }
            >
              {options.map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
            <span className="block text-xs font-normal text-muted">{hint}</span>
          </label>
        ))}
        <div className="col-span-2 space-y-3">
          <button disabled={busy} className="button button-primary">
            {busy ? "Saving…" : "Save preferences"}
          </button>
          <Outcome error={error} done={done} />
        </div>
      </form>
    </Section>
  );
}

function EmailSection() {
  const { user, updateUser } = useAppData();
  const { busy, error, done, run } = useAction();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  return (
    <Row title="Email" detail={user?.email}>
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
    </Row>
  );
}

function PasswordSection() {
  const { user } = useAppData();
  const { busy, error, done, run } = useAction();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");

  return (
    <Row title="Password">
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
    </Row>
  );
}

function DataSection() {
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
    <Row title="Your data">
      <p className="text-muted">
        Download your workouts and goals as a JSON file. Use a browser on your
        computer, because the iPhone app can&apos;t save files.
      </p>
      <button disabled={busy} onClick={() => run(download)} className="button">
        {busy ? "Preparing…" : "Download my data"}
      </button>
      <Outcome error={error} done={done} />
    </Row>
  );
}

function LogoutSection() {
  const { logout } = useAppData();
  const { busy, error, done, run } = useAction();

  return (
    <Section title="Log out">
      <div className="flex flex-wrap gap-3">
        <button onClick={logout} className="button">
          Log out
        </button>
        <button
          disabled={busy}
          onClick={() =>
            run(async () => {
              const { ended } = await logoutOtherDevices();
              if (ended === 0) return "You aren't logged in anywhere else.";
              return `Logged out ${ended} other ${ended === 1 ? "login" : "logins"}.`;
            })
          }
          className="button button-quiet"
        >
          Log out my other devices
        </button>
      </div>
      <Outcome error={error} done={done} />
    </Section>
  );
}

function DeleteSection() {
  const router = useRouter();
  const { user, workouts, goals } = useAppData();
  const { busy, error, run } = useAction();
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState("");

  return (
    <Row title="Delete account">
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
    </Row>
  );
}

export default function SettingsPage() {
  return (
    <>
      <h1 className="sr-only">Settings</h1>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-4">
          <ProfileSection />
          <PreferencesSection />
          <EffortSection />
        </div>

        <div className="min-w-0 space-y-4">
          <section id="connected-apps" className="scroll-mt-4 space-y-2">
            <h2 className="font-bold">Connected apps</h2>
            <Concept2Card />
            <GarminCard />
          </section>

          <div className="card card-wide divide-y divide-line">
            <EmailSection />
            <PasswordSection />
            <DataSection />
            <DeleteSection />
          </div>

          <LogoutSection />
        </div>
      </div>
    </>
  );
}
