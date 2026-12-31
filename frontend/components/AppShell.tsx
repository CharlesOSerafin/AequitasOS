"use client";

import {
  CalendarBlank,
  ChartBar,
  GearSix,
  House,
  PlusCircle,
} from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAppData } from "@/components/AppData";
import Logo from "@/components/Logo";
import { NAME } from "@/lib/brand";

const PAGES = [
  { href: "/today", label: "Today", Icon: House },
  { href: "/plan", label: "Plan", Icon: CalendarBlank },
  { href: "/log", label: "Log", Icon: PlusCircle },
  { href: "/progress", label: "Progress", Icon: ChartBar },
];

// Says that the server is away and how old the page is.
function OfflineCard() {
  const { offline, retry } = useAppData();
  const [trying, setTrying] = useState(false);
  const since = offline?.since && new Date(offline.since);

  return (
    <section
      role="alert"
      className="card card-wide flex flex-wrap items-center justify-between gap-3 p-4"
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
  const onProfile = pathname.startsWith("/settings/account");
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
      {/* Profile on the left, the logo in the middle and settings on the
          right. On a phone the logo only shows on Today, and the other pages
          have their name there. Settings screens have a header of their own.
          The iPhone app fills the strip beside the notch with the page color,
          so this sits on that color too. */}
      <header className="sm:border-b sm:border-line sm:bg-surface">
        <div
          className={`relative mx-auto flex min-h-13 max-w-5xl items-center justify-between px-4 sm:min-h-15 sm:px-8 ${
            inSettings ? "max-sm:contents" : ""
          }`}
        >
          <Link
            href="/settings/account"
            aria-label="Profile"
            title="Profile"
            aria-current={onProfile ? "page" : undefined}
            className={`-ml-1 flex size-11 shrink-0 items-center justify-center ${
              inSettings ? "max-sm:hidden" : ""
            }`}
          >
            <span
              className={`flex size-9 items-center justify-center rounded-full text-sm font-semibold ${
                onProfile
                  ? "bg-primary text-on-primary"
                  : "bg-surface sm:bg-track"
              }`}
            >
              {(user?.first_name || user?.email || "?")[0].toUpperCase()}
            </span>
          </Link>

          <Link
            href="/today"
            className={`absolute left-1/2 min-h-11 -translate-x-1/2 items-center gap-2.5 text-xl font-bold sm:flex ${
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
              className="absolute left-1/2 -translate-x-1/2 text-lg font-bold sm:hidden"
            >
              {title}
            </p>
          )}

          <nav
            aria-label="Main"
            // On a computer there are two links on each side of the logo.
            className="fixed inset-x-0 bottom-0 z-10 flex border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] sm:static sm:border-0 sm:bg-transparent sm:pb-0"
          >
            {PAGES.map((page) => {
              const current =
                pathname === page.href || pathname.startsWith(`${page.href}/`);

              return (
                <Link
                  key={page.href}
                  href={page.href}
                  aria-current={current ? "page" : undefined}
                  className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 px-1 text-xs font-medium sm:min-h-11 sm:w-20 sm:flex-none sm:text-base sm:nth-3:ml-32 lg:w-28 ${
                    current
                      ? "text-primary sm:font-semibold"
                      : "text-muted sm:hover:text-foreground"
                  }`}
                >
                  <page.Icon
                    size={26}
                    weight={current ? "fill" : "regular"}
                    className="sm:hidden"
                  />
                  {page.label}
                </Link>
              );
            })}
          </nav>

          <Link
            href="/settings"
            aria-label="Settings"
            title="Settings"
            aria-current={inSettings && !onProfile ? "page" : undefined}
            className={`-mr-2 flex size-11 shrink-0 items-center justify-center ${
              inSettings ? "max-sm:hidden" : ""
            } ${inSettings && !onProfile ? "text-primary" : ""}`}
          >
            <GearSix
              size={26}
              weight={inSettings && !onProfile ? "fill" : "regular"}
            />
          </Link>
        </div>
      </header>

      <main
        className={`mx-auto max-w-5xl space-y-2 px-4 pb-24 sm:space-y-4 sm:pt-5 sm:px-8 sm:pb-12 ${
          inSettings ? "pt-3" : "pt-1"
        }`}
      >
        {error && (
          <div
            ref={errorBox}
            role="alert"
            className="flex items-start justify-between gap-4 rounded-xl bg-danger-surface p-4 text-danger"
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
