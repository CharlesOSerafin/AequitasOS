import Link from "next/link";

function Chevron({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`size-5 shrink-0 ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 5l7 7-7 7" />
    </svg>
  );
}

// One screen of the settings, with its title and a way back to `parent`.
// On a computer the main list stays beside it, so only deeper screens need
// the way back there.
export function Screen({
  title,
  parent = { href: "/settings", label: "Settings" },
  children,
}: {
  title: string;
  parent?: { href: string; label: string };
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-4">
      <div className="grid min-h-11 grid-cols-[1fr_auto_1fr] items-center gap-2 lg:flex lg:gap-3">
        <Link
          href={parent.href}
          // So that swiping back afterwards doesn't return to this screen.
          replace
          className={`-ml-2 flex min-h-11 items-center justify-self-start pr-2 text-primary ${
            parent.href === "/settings" ? "lg:hidden" : ""
          }`}
        >
          <Chevron className="rotate-180" />
          {parent.label}
        </Link>
        <h1 className="text-lg font-bold">{title}</h1>
      </div>
      {children}
    </div>
  );
}

// A group of rows.
export function List({ children }: { children: React.ReactNode }) {
  return (
    <ul className="card card-wide divide-y divide-line overflow-hidden">
      {children}
    </ul>
  );
}

const ROW =
  "flex min-h-13 w-full items-center gap-3 px-4 py-2 text-left hover:bg-track";

// A row that opens another screen.
export function LinkRow({
  href,
  title,
  detail,
  warning = false,
  current = false,
  danger = false,
}: {
  href: string;
  title: string;
  detail?: string;
  // Shows the detail as a problem.
  warning?: boolean;
  // Marks the screen that's open beside the list, on a computer.
  current?: boolean;
  danger?: boolean;
}) {
  return (
    <li>
      <Link
        href={href}
        aria-current={current ? "page" : undefined}
        className={`${ROW} ${current ? "lg:bg-track" : ""}`}
      >
        <span className={`shrink-0 font-semibold ${danger ? "text-danger" : ""}`}>
          {title}
        </span>
        <span
          className={`min-w-0 flex-1 truncate text-right text-sm ${
            warning ? "text-danger" : "text-muted"
          }`}
        >
          {detail}
        </span>
        <Chevron className="text-muted" />
      </Link>
    </li>
  );
}

// A row that does something right away.
export function ButtonRow({
  disabled = false,
  onClick,
  children,
}: {
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <li>
      <button
        disabled={disabled}
        onClick={onClick}
        className={`${ROW} cursor-pointer font-semibold text-primary disabled:cursor-default disabled:opacity-50`}
      >
        {children}
      </button>
    </li>
  );
}

// A card for a form or a few lines of text.
export function Panel({ children }: { children: React.ReactNode }) {
  return <div className="card card-wide space-y-3 p-4">{children}</div>;
}
