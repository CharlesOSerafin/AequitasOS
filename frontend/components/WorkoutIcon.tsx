"use client";

import {
  Barbell,
  Heartbeat,
  PersonSimpleBike,
  PersonSimpleRun,
  Timer,
} from "@phosphor-icons/react";
import { BLADE } from "@/components/Logo";

// The oar from the logo, drawn like the other icons.
function Oar({ size }: { size: number }) {
  return (
    <svg
      viewBox="0 0 256 256"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={16}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M28 228L136 120" />
      <path
        d={BLADE}
        transform="translate(130 126) rotate(-45) scale(.14) translate(-97 -427)"
        fill="currentColor"
        stroke="none"
      />
    </svg>
  );
}

// The colors tell types apart where there's only room for a dot.
const TYPES: Record<string, { color: string; Icon: typeof Oar }> = {
  rowing: { color: "var(--primary)", Icon: Oar },
  running: { color: "var(--good)", Icon: PersonSimpleRun as typeof Oar },
  biking: { color: "var(--type-biking)", Icon: PersonSimpleBike as typeof Oar },
  lifting: { color: "var(--foreground)", Icon: Barbell as typeof Oar },
  recovery: { color: "var(--type-recovery)", Icon: Heartbeat as typeof Oar },
};

const OTHER = { color: "var(--control)", Icon: Timer as typeof Oar };

export function typeColor(type: string): string {
  return (TYPES[type] ?? OTHER).color;
}

export default function WorkoutIcon({ type }: { type: string }) {
  const { Icon } = TYPES[type] ?? OTHER;

  return (
    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-track">
      <Icon size={22} />
    </span>
  );
}
