import { Panel, Screen } from "@/components/settings/Screen";

// A screen opened from the account screen.
export default function AccountScreen({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Screen
      title={title}
      parent={{ href: "/settings/account", label: "Account" }}
    >
      <Panel>{children}</Panel>
    </Screen>
  );
}
