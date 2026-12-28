"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAppData } from "@/components/AppData";
import Logo from "@/components/Logo";

// `icon` is the path of a 24 by 24 line icon.
const PAGES = [
  {
    href: "/dashboard",
    label: "Dashboard",
    icon: "M4 11l8-7 8 7v9h-5.5v-6h-5v6H4z",
  },
  {
    href: "/workouts",
    label: "Workouts",
    icon: "M12 21a8 8 0 100-16 8 8 0 000 16zM12 9v4l2.5 2M9.5 2h5",
  },
  {
    href: "/plan",
    label: "Plan",
    icon: "M5 5.5h14V20H5zM5 10h14M9 3v4M15 3v4M9 15l2 2 4-4",
  },
  {
    href: "/goals",
    label: "Goals",
    icon: "M6 21V4M6 5h12l-3 4 3 4H6",
  },
  {
    href: "/settings",
    label: "Settings",
    icon: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4",
  },
];

// Header, page links and error message around every signed-in page. The
// links sit in the header on a computer and along the bottom on a phone.
export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, loading, error, clearError } = useAppData();
  const onDashboard = pathname === "/dashboard";
  const errorBox = useRef<HTMLDivElement>(null);

  // The message sits above the forms, so bring it into view on a phone.
  useEffect(() => {
    if (error) errorBox.current?.scrollIntoView({ block: "center" });
  }, [error]);

  return (
    // Pages only scroll up and down. Everything should fit, and clipping keeps
    // one thing that doesn't from moving the whole page.
    <div className="min-h-screen overflow-x-clip">
      {/* On a phone the logo only shows on the dashboard, which leaves more
          room on the other pages. The iPhone app fills the strip beside the
          notch with the page color, so the logo sits on that color too. */}
      <header className="on-brand-wide sm:bg-brand sm:text-white">
        <div className="mx-auto flex max-w-6xl items-center gap-8 sm:px-8 sm:py-3">
          <Link
            href="/dashboard"
            className={`min-h-11 items-center gap-2.5 text-lg font-bold max-sm:px-4 sm:flex sm:min-h-0 ${
              onDashboard ? "flex" : "hidden"
            }`}
          >
            <Logo className="size-8 sm:size-9" />
            AequitasOS
          </Link>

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

          {user && (
            <p className="ml-auto hidden min-w-0 truncate text-sm text-white/80 md:block">
              {user.first_name || user.email}
            </p>
          )}
        </div>
      </header>

      <main
        className={`mx-auto max-w-6xl space-y-4 px-4 pb-24 sm:pt-5 sm:px-8 sm:pb-12 ${
          onDashboard ? "pt-1" : "pt-3"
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

        {loading ? <p className="text-muted">Loading your training…</p> : children}
      </main>
    </div>
  );
}
