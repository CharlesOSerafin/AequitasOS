"use client";

import { usePathname } from "next/navigation";
import SettingsMenu from "@/components/settings/SettingsMenu";

// On a phone the main list and each screen take turns. On a computer they
// sit side by side.
export default function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const onMainList = usePathname() === "/settings";

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[20rem_minmax(0,36rem)]">
      <div className={`min-w-0 ${onMainList ? "" : "hidden lg:block"}`}>
        <SettingsMenu />
      </div>
      <div className={`min-w-0 ${onMainList ? "hidden lg:block" : ""}`}>
        {children}
      </div>
    </div>
  );
}
