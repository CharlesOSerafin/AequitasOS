"use client";

import { useAppData } from "@/components/AppData";
import { Outcome, useAction } from "@/components/settings/forms";
import { ButtonRow, LinkRow, List, Screen } from "@/components/settings/Screen";
import { logoutOtherDevices } from "@/lib/api";

export default function AccountPage() {
  const { user } = useAppData();
  const { busy, error, done, run } = useAction();

  return (
    <Screen title="Account">
      <List>
        <LinkRow
          href="/settings/account/name"
          title="Name"
          detail={
            [user?.first_name, user?.last_name].filter(Boolean).join(" ") ||
            "Not set"
          }
        />
        <LinkRow
          href="/settings/account/email"
          title="Email"
          detail={user?.email}
        />
        <LinkRow href="/settings/account/password" title="Password" />
      </List>

      <List>
        <LinkRow href="/settings/account/data" title="Download my data" />
        <ButtonRow
          disabled={busy}
          onClick={() =>
            run(async () => {
              const { ended } = await logoutOtherDevices();
              if (ended === 0) return "You aren't logged in anywhere else.";
              return `Logged out ${ended} other ${ended === 1 ? "login" : "logins"}.`;
            })
          }
        >
          Log out my other devices
        </ButtonRow>
      </List>
      <Outcome error={error} done={done} />

      <List>
        <LinkRow
          href="/settings/account/delete"
          title="Delete account"
          danger
        />
      </List>
    </Screen>
  );
}
