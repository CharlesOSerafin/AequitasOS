"use client";

import { useState } from "react";
import { useAppData } from "@/components/AppData";
import { Outcome, useAction } from "@/components/settings/forms";
import { List, Screen } from "@/components/settings/Screen";
import { updateAccount } from "@/lib/api";
import type { Preferences } from "@/lib/types";

// Each preference, its choices and what it changes.
const PREFERENCES: {
  name: keyof Preferences;
  label: string;
  hint: string;
  options: [value: string, label: string][];
}[] = [
  {
    name: "rowing_unit",
    label: "Rowing",
    hint: "Splits stay per 500 m.",
    options: [
      ["m", "m"],
      ["km", "km"],
      ["mi", "mi"],
    ],
  },
  {
    name: "rowing_display",
    label: "Rowing speed",
    hint: "Watts only fit erg rows.",
    options: [
      ["pace", "Split"],
      ["watts", "Watts"],
    ],
  },
  {
    name: "running_unit",
    label: "Running",
    hint: "Distance and pace.",
    options: [
      ["km", "km"],
      ["mi", "mi"],
    ],
  },
  {
    name: "running_display",
    label: "Running speed",
    hint: "Pace, or distance an hour.",
    options: [
      ["pace", "Pace"],
      ["speed", "Speed"],
    ],
  },
  {
    name: "biking_unit",
    label: "Biking",
    hint: "Distance and speed.",
    options: [
      ["km", "km"],
      ["mi", "mi"],
    ],
  },
  {
    name: "weight_unit",
    label: "Lifting",
    hint: "And body weight.",
    options: [
      ["kg", "kg"],
      ["lb", "lb"],
    ],
  },
  {
    name: "week_start",
    label: "Week starts on",
    hint: "Used by the weekly charts.",
    options: [
      ["monday", "Mon"],
      ["sunday", "Sun"],
    ],
  },
];

export default function PreferencesPage() {
  const { preferences, updateUser } = useAppData();
  const { error, run } = useAction();
  // Choices that are still being saved.
  const [saving, setSaving] = useState<Partial<Preferences>>({});

  function choose(name: keyof Preferences, value: string) {
    setSaving((current) => ({ ...current, [name]: value }));
    run(async () => {
      try {
        updateUser(await updateAccount({ [name]: value }));
      } finally {
        // Unless it was changed again in the meantime.
        setSaving((current) =>
          current[name] === value ? { ...current, [name]: undefined } : current
        );
      }
      return "";
    });
  }

  return (
    <Screen title="Units and display">
      <List>
        {PREFERENCES.map(({ name, label, hint, options }) => {
          const chosen = saving[name] ?? preferences[name];

          return (
            <li key={name}>
              <fieldset className="flex items-center gap-3 px-4 py-3">
                <legend className="sr-only">{label}</legend>
                <div className="min-w-0 flex-1">
                  <p aria-hidden="true" className="font-semibold">
                    {label}
                  </p>
                  <p className="text-sm text-muted">{hint}</p>
                </div>
                <div className="flex shrink-0 rounded-lg bg-track p-1">
                  {options.map(([value, text]) => (
                    <label
                      key={value}
                      className={`relative flex min-h-9 min-w-12 cursor-pointer items-center justify-center rounded-md px-3 text-sm outline-offset-2 outline-chart has-focus-visible:outline-2 ${
                        value === chosen ? "bg-surface font-bold" : "text-muted"
                      }`}
                    >
                      <input
                        type="radio"
                        name={name}
                        value={value}
                        checked={value === chosen}
                        onChange={() => choose(name, value)}
                        className="absolute inset-0 cursor-pointer opacity-0"
                      />
                      {text}
                    </label>
                  ))}
                </div>
              </fieldset>
            </li>
          );
        })}
      </List>
      <Outcome error={error} done="" />
    </Screen>
  );
}
