// A small label over a big number. Use it inside a <dl>.
export default function Figure({
  label,
  value,
  large = false,
}: {
  label: string;
  value: string;
  large?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col justify-between">
      <dt className="text-sm opacity-75">{label}</dt>
      <dd
        className={`font-bold tabular-nums ${large ? "text-2xl sm:text-3xl" : "text-xl"}`}
      >
        {value}
      </dd>
    </div>
  );
}
