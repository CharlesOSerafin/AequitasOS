// Each type has a color from the blue, green and black palette and a
// 24 by 24 line icon. Other types get a stopwatch.
const TYPES: Record<string, { color: string; icon: string }> = {
  rowing: {
    color: "var(--chart)",
    // A rower on an erg, like the app icon.
    icon: "M18.5 3a1 1 0 100 2 1 1 0 000-2zM18.5 9L17 16l-5-3-2.2 3.3M18.5 9l-11 2.5M2 20.5h20M4.3 12a2.6 2.6 0 100 5.2 2.6 2.6 0 000-5.2z",
  },
  running: {
    color: "var(--good)",
    icon: "M15 5.5a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM6 10l3-3 4 1-2 6 4 2v5M11 14l-2 3H5M13 8l2 3h4",
  },
  biking: {
    color: "var(--type-biking)",
    icon: "M6 20a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM18 20a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM6 16.5L9 9h6l3 7.5M9 9l3.5 7.5L15 9l-1-3h3M7.5 7h3",
  },
  lifting: {
    color: "var(--foreground)",
    icon: "M8 12h8M6 6v12M18 6v12M3 9v6M21 9v6",
  },
  recovery: {
    color: "var(--type-recovery)",
    icon: "M12 20S4 15 4 9a4 4 0 018-1.5A4 4 0 0120 9c0 6-8 11-8 11z",
  },
};

const OTHER = {
  color: "var(--control)",
  icon: "M12 21a8 8 0 100-16 8 8 0 000 16zM12 9v4l2.5 2M9.5 2h5",
};

export function typeColor(type: string): string {
  return (TYPES[type] ?? OTHER).color;
}

export default function WorkoutIcon({ type }: { type: string }) {
  const { color, icon } = TYPES[type] ?? OTHER;

  return (
    <span
      className="flex size-10 shrink-0 items-center justify-center rounded-full text-surface"
      style={{ background: color }}
    >
      <svg
        viewBox="0 0 24 24"
        className="size-6"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d={icon} />
      </svg>
    </span>
  );
}
