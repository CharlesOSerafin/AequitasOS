"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAppData } from "@/components/AppData";

const PAGES = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/workouts", label: "Workouts" },
  { href: "/goals", label: "Goals" },
];

// Header, page links and error message around every signed-in page. The
// links sit in the header on a computer and along the bottom on a phone.
export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, loading, error, clearError, logout } = useAppData();
  const errorBox = useRef<HTMLDivElement>(null);

  // The message sits above the forms, so bring it into view on a phone.
  useEffect(() => {
    if (error) errorBox.current?.scrollIntoView({ block: "center" });
  }, [error]);

  return (
    <div className="min-h-screen">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl items-center gap-8 px-4 py-3 sm:px-8">
          <Link href="/dashboard" className="text-lg font-bold">
            Aequitas
          </Link>

          <nav
            aria-label="Main"
            className="fixed inset-x-0 bottom-0 z-10 flex border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] sm:static sm:gap-2 sm:border-0 sm:pb-0"
          >
            {PAGES.map((page) => {
              const current = pathname === page.href;

              return (
                <Link
                  key={page.href}
                  href={page.href}
                  aria-current={current ? "page" : undefined}
                  className={`flex min-h-14 flex-1 items-center justify-center border-t-2 px-3 sm:min-h-11 sm:border-t-0 sm:border-b-2 ${
                    current
                      ? "border-chart font-semibold"
                      : "border-transparent text-muted hover:text-foreground"
                  }`}
                >
                  {page.label}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex min-w-0 items-center gap-4">
            {user && (
              <p className="hidden truncate text-sm text-muted md:block">
                {user.first_name || user.email}
              </p>
            )}
            <button onClick={logout} className="button">
              Log out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 pt-6 pb-28 sm:px-8 sm:pb-12">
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
