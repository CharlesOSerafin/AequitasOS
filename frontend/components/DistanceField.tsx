"use client";

import { useState } from "react";
import { fromMeters, toMeters, type DistanceUnit } from "@/lib/units";

function toText(meters: number | null, unit: DistanceUnit) {
  return meters === null ? "" : String(Number(fromMeters(meters, unit).toFixed(3)));
}

// A distance typed in the given unit and passed on in meters. The exact
// meters are kept until the user types, so opening a form and saving it
// doesn't round the distance.
export default function DistanceField({
  label,
  unit,
  meters,
  onChange,
  required = false,
  placeholder,
  className = "",
}: {
  label: string;
  unit: DistanceUnit;
  meters: number | null;
  onChange: (meters: number | null) => void;
  required?: boolean;
  placeholder?: string;
  className?: string;
}) {
  const [shown, setShown] = useState({ meters, unit, text: toText(meters, unit) });

  // The form was cleared, or another unit applies now.
  if (shown.meters !== meters || shown.unit !== unit) {
    setShown({ meters, unit, text: toText(meters, unit) });
  }

  return (
    <label className={`field-label ${className}`}>
      <span>{label}</span>
      <input
        className="field"
        type="number"
        inputMode="decimal"
        // Zero doesn't count as an answer when a distance is required.
        min={!required ? 0 : unit === "m" ? 1 : 0.001}
        step="any"
        required={required}
        placeholder={placeholder}
        value={shown.text}
        onChange={(e) => {
          const text = e.target.value;
          const typed = text === "" ? null : toMeters(Number(text), unit);
          setShown({ meters: typed, unit, text });
          onChange(typed);
        }}
      />
    </label>
  );
}
