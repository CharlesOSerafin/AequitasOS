import { useRef, useState } from "react";

// 59.96 seconds would show as 60, so round the whole time first.
function toTexts(minutes: string) {
  if (minutes === "") return { whole: "", seconds: "" };
  const tenths = Math.round(Number(minutes) * 600);
  const seconds = (tenths % 600) / 10;
  return {
    whole: String(Math.floor(tenths / 600)),
    seconds: seconds ? String(seconds).padStart(seconds < 10 ? 2 : 0, "0") : "",
  };
}

// Minutes and seconds in two fields, because the number keyboards of phones
// have no colon. The minutes are kept as text, so that a time that isn't
// touched stays exactly as it was.
export default function TimeField({
  label = "Min : sec",
  className = "",
  minutes,
  onChange,
}: {
  label?: string;
  className?: string;
  // "" while it's empty.
  minutes: string;
  onChange: (minutes: string) => void;
}) {
  const secondsField = useRef<HTMLInputElement>(null);
  const [shown, setShown] = useState({ minutes, ...toTexts(minutes) });

  // It was changed from outside, such as by clearing the form.
  if (shown.minutes !== minutes) setShown({ minutes, ...toTexts(minutes) });

  function change(whole: string, seconds: string) {
    if (Number(seconds) >= 60) seconds = "59";
    const changed =
      whole === "" && !Number(seconds)
        ? ""
        : String(Number(whole) + Number(seconds) / 60);
    setShown({ minutes: changed, whole, seconds });
    onChange(changed);
  }

  // Digits, and one after the point.
  const tidy = (text: string) =>
    text.replace(",", ".").match(/\d{0,2}(?:\.\d?)?/)?.[0] ?? "";

  return (
    <div role="group" aria-label={label} className={`field-label ${className}`}>
      <span aria-hidden="true">{label}</span>
      <div className="flex items-center gap-1">
        <input
          className="field px-2 text-center"
          aria-label="Minutes"
          inputMode="numeric"
          autoComplete="off"
          // Seconds alone are fine.
          required={!shown.seconds}
          value={shown.whole}
          onChange={(e) => {
            // "6:10.9" or "6." goes on to the seconds.
            const [, whole, more] = e.target.value.match(/^\D*(\d{0,4})\d*(?:[.:,](.*))?/)!;
            change(whole, more === undefined ? shown.seconds : tidy(more));
            if (more !== undefined) secondsField.current?.focus();
          }}
        />
        <span aria-hidden="true">:</span>
        <input
          ref={secondsField}
          className="field px-2 text-center"
          aria-label="Seconds"
          // With a point for the tenths.
          inputMode="decimal"
          autoComplete="off"
          placeholder="00"
          value={shown.seconds}
          onChange={(e) => change(shown.whole, tidy(e.target.value))}
        />
      </div>
    </div>
  );
}
