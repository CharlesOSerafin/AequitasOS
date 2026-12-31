// Joins its shaft at 97, 427.
export const BLADE =
  "M97 372C380 318 680 262 948 235Q966 234 969 250L1028 628Q1030 646 1012 647C760 664 480 678 234 676Q216 676 211 660C190 590 155 535 97 484Z";
const PLACE = "translate(622 590) scale(.34) translate(-97 -427)";

// An A with a sweep oar for its crossbar, on the app icon's black tile.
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
      <path d="M200 796L420 236L640 796" stroke="#fff" strokeWidth="90" />
      <g transform="rotate(-14 512 600)">
        {/* The same shapes in black first, for a gap around the oar. */}
        <path d="M140 590H634" stroke="#101113" strokeWidth="94" />
        <path
          d={BLADE}
          transform={PLACE}
          fill="#101113"
          stroke="#101113"
          strokeWidth="165"
        />
        <path d="M140 590H634" stroke="#338ced" strokeWidth="38" />
        <path d={BLADE} transform={PLACE} fill="#338ced" />
      </g>
    </svg>
  );
}
