// The rower from the app icon, on the same black tile.
export default function Logo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 1024 1024"
      className={`shrink-0 ${className ?? ""}`}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect width="1024" height="1024" rx="230" fill="#101113" />
      <g stroke="#338ced" strokeWidth="48">
        <circle cx="256" cy="606" r="112" />
        <path d="M178 768h156M330 690h554M836 690v78" />
        <path d="M340 516l170-38" strokeWidth="26" />
      </g>
      <circle cx="752" cy="270" r="66" fill="#fff" />
      <path
        d="M526 474l114 20 108-88-48 196-148-56-122 70"
        stroke="#fff"
        strokeWidth="62"
      />
    </svg>
  );
}
