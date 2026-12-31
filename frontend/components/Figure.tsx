// A small label over a number. Use it inside a <dl>.
export default function Figure({
  label,
  value,
  unit,
  large = false,
}: {
  label: string;
  value: string;
  // Shown smaller after the number.
  unit?: string;
  large?: boolean;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd
        className={`font-semibold tabular-nums ${large ? "text-3xl" : "text-lg"}`}
      >
        {value}
        {unit && (
          <span className={large ? "text-lg" : "text-sm"}> {unit}</span>
        )}
      </dd>
    </div>
  );
}
