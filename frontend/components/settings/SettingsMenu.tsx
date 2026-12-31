"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAppData } from "@/components/AppData";
import { ButtonRow, LinkRow, List } from "@/components/settings/Screen";

// The main list of settings.
export default function SettingsMenu() {
  const pathname = usePathname();
  const { user, preferences, concept2, garmin, logout } = useAppData();

  const name = [user?.first_name, user?.last_name].filter(Boolean).join(" ");
  const heading = name || user?.email || "Account";
  const accountOpen = pathname.startsWith("/settings/account");

  const connected = [
    { name: "Concept2", status: concept2 },
    { name: "Garmin", status: garmin },
  ].filter((app) => app.status?.connected);
  const failing = connected.some((app) => app.status?.error);

  return (
    <div className="space-y-4">
      <h1 className="flex min-h-11 items-center text-2xl font-bold">Settings</h1>

      <Link
        href="/settings/account"
        aria-current={accountOpen ? "page" : undefined}
        className={`card card-wide flex items-center gap-3 p-4 hover:bg-track ${
          accountOpen ? "lg:bg-track" : ""
        }`}
      >
        <span
          aria-hidden="true"
          className="flex size-12 shrink-0 items-center justify-center rounded-full bg-track text-xl font-semibold"
        >
          {heading[0].toUpperCase()}
        </span>
        <span className="min-w-0">
          <span className="block truncate font-bold">{heading}</span>
          <span className="block truncate text-sm text-muted">
            Account and password
          </span>
        </span>
      </Link>

      <List>
        <LinkRow
          href="/settings/preferences"
          title="Units and display"
          detail={`${preferences.distance_unit}, ${preferences.weight_unit}`}
          // On a computer this shows until another screen is picked.
          current={
            pathname === "/settings" || pathname === "/settings/preferences"
          }
        />
        <LinkRow
          href="/settings/background"
          title="Background"
          detail={user?.fitness_level ? "" : "Not filled in"}
          current={pathname === "/settings/background"}
        />
        <LinkRow
          href="/settings/connected-apps"
          title="Connected apps"
          detail={
            failing
              ? "Needs attention"
              : connected.map((app) => app.name).join(", ")
          }
          warning={failing}
          current={pathname === "/settings/connected-apps"}
        />
      </List>

      <List>
        <ButtonRow onClick={logout}>Log out</ButtonRow>
      </List>
    </div>
  );
}
