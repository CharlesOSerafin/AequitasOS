"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAppData } from "@/components/AppData";
import Logo from "@/components/Logo";
import { NAME } from "@/lib/brand";

// `icon` is the path of a 24 by 24 line icon.
const PAGES = [
  {
    href: "/today",
    label: "Today",
    icon: "M12 8a4 4 0 100 8 4 4 0 000-8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4",
  },
  {
    href: "/plan",
    label: "Plan",
    icon: "M5 5.5h14V20H5zM5 10h14M9 3v4M15 3v4M9 15l2 2 4-4",
  },
  {
    href: "/log",
    label: "Log",
    icon: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 8v8M8 12h8",
  },
  {
    href: "/progress",
    label: "Progress",
    icon: "M4 20h16M7 16v-4M12 16V5M17 16V9",
  },
];

// Says that the server is away and how old the page is.
function OfflineCard() {
  const { offline, retry } = useAppData();
  const [trying, setTrying] = useState(false);
  const since = offline?.since && new Date(offline.since);

  return (
    <section
      role="alert"
      className="card flex flex-wrap items-center justify-between gap-3 p-4"
    >
      <div className="min-w-0 flex-1 basis-60">
        <h2 className="font-bold">Can&apos;t reach your Mac</h2>
        <p className="text-sm text-muted">
          {since
            ? `This is from ${since.toLocaleString(undefined, {
                weekday: "short",
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })}. New workouts can't be saved until it's back.`
            : "Check that it's awake and that you're on the same Wi-Fi. This page keeps looking for it."}
        </p>
      </div>
      <button
        disabled={trying}
        onClick={async () => {
          setTrying(true);
          await retry();
          setTrying(false);
        }}
        className="button"
      >
        {trying ? "Trying…" : "Try again"}
      </button>
    </section>
  );
}

// Header, page links and error message around every signed-in page. The
// links sit in the header on a computer and along the bottom on a phone.
export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, loading, error, clearError, offline, notice } = useAppData();
  const onToday = pathname === "/today";
  const inSettings = pathname.startsWith("/settings");
  const title = PAGES.find((page) => pathname.startsWith(page.href))?.label;
  const errorBox = useRef<HTMLDivElement>(null);

  // The message sits above the forms, so bring it into view on a phone.
  useEffect(() => {
    if (error) errorBox.current?.scrollIntoView({ block: "center" });
  }, [error]);

  return (
    // Pages only scroll up and down. Everything should fit, and clipping keeps
    // one thing that doesn't from moving the whole page.
    <div className="min-h-screen overflow-x-clip">
      {/* On a phone the logo only shows on Today, and the other pages have
          their name there. Settings screens have a header of their own. The
          iPhone app fills the strip beside the notch with the page color, so
          this sits on that color too. */}
      <header className="on-brand-wide sm:bg-brand sm:text-white">
        <div
          className={`mx-auto flex max-w-6xl items-center gap-8 px-4 sm:px-8 sm:py-3 ${
            inSettings ? "max-sm:contents" : ""
          }`}
        >
          <Link
            href="/today"
            className={`min-h-13 items-center gap-2.5 text-xl font-bold sm:flex sm:min-h-0 ${
              onToday ? "flex" : "hidden"
            }`}
          >
            <Logo className="size-9" />
            {NAME}
          </Link>
          {!onToday && !inSettings && (
            // Each page has its own heading for screen readers.
            <p
              aria-hidden="true"
              className="flex min-h-13 items-center text-xl font-bold sm:hidden"
            >
              {title}
            </p>
          )}

          <nav
            aria-label="Main"
            className="fixed inset-x-0 bottom-0 z-10 flex border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] sm:static sm:gap-1 sm:border-0 sm:bg-transparent sm:pb-0"
          >
            {PAGES.map((page) => {
              const current =
                pathname === page.href || pathname.startsWith(`${page.href}/`);

              return (
                <Link
                  key={page.href}
                  href={page.href}
                  aria-current={current ? "page" : undefined}
                  className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 px-1 text-xs sm:min-h-10 sm:rounded-full sm:px-4 sm:text-base ${
                    current
                      ? "font-bold text-primary sm:bg-white sm:font-semibold sm:text-[#0e3a5a]"
                      : "text-muted sm:text-white sm:hover:bg-white/15"
                  }`}
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="size-6 sm:hidden"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={current ? 2.5 : 1.8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d={page.icon} />
                  </svg>
                  {page.label}
                </Link>
              );
            })}
          </nav>

          <Link
            href="/settings"
            aria-label="Settings"
            title="Settings"
            aria-current={inSettings ? "page" : undefined}
            className={`-mr-1 ml-auto flex size-11 shrink-0 items-center justify-center ${
              inSettings ? "max-sm:hidden" : ""
            }`}
          >
            <span
              className={`flex size-9 items-center justify-center rounded-full font-bold ${
                inSettings
                  ? "bg-white text-[#0e3a5a]"
                  : "bg-brand text-white sm:bg-white/15"
              }`}
            >
              {(user?.first_name || user?.email || "?")[0].toUpperCase()}
            </span>
          </Link>
        </div>
      </header>

      <main
        className={`mx-auto max-w-6xl space-y-4 px-4 pb-24 sm:pt-5 sm:px-8 sm:pb-12 ${
          inSettings ? "pt-3" : "pt-1"
        }`}
      >
        {error && (
          <div
            ref={errorBox}
            role="alert"
            className="flex items-start justify-between gap-4 rounded-xl border border-danger bg-danger-surface p-4 text-danger"
          >
            <p>{error}</p>
            <button onClick={clearError} className="cursor-pointer underline">
              Dismiss
            </button>
          </div>
        )}

        {offline && <OfflineCard />}

        {loading ? (
          <p className="text-muted">Loading your training…</p>
        ) : (
          // With nothing loaded there's nothing to show.
          (user || !offline) && children
        )}
      </main>

      {/* Above the tabs on a phone. */}
      <div
        role="status"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 flex justify-center px-4 sm:bottom-6"
      >
        {notice && (
          <p
            key={notice.id}
            className="pointer-events-auto flex min-h-11 items-center gap-4 rounded-lg bg-foreground px-4 font-semibold text-background shadow-lg"
          >
            {notice.text}
            {notice.undo && (
              <button
                onClick={notice.undo}
                className="-mr-2 min-h-11 cursor-pointer px-2 underline"
              >
                Undo
              </button>
            )}
          </p>
        )}
      </div>
    </div>
  );
}
