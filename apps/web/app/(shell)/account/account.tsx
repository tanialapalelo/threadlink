"use client";

import { Avatar } from "@/components/avatar";
import { ButtonLink } from "@/components/button";
import { NotificationSettings } from "@/components/notifications/settings";
import { Page, Panel } from "@/components/shell/page";
import { useAccount } from "@/lib/account-context";
import { t } from "@/lib/messages";
import { LogOut } from "./log-out";

// Everything about the person, and nothing about one space.
export function Account() {
  const { me } = useAccount();
  return (
    <Page title={t("account.title")}>
      <div className="grid max-w-[1120px] items-start gap-5 desk:gap-6 wide:grid-cols-[minmax(0,1fr)_400px]">
        <Panel title={t("notifications.title")}>
          <NotificationSettings />
        </Panel>
        <div className="flex flex-col gap-5 desk:gap-6">
          <Panel title={t("account.you")}>
            <div className="mt-3 flex items-center gap-3">
              <Avatar person={me} size="large" />
              <p className="min-w-0 flex-1 truncate font-medium">{me.name}</p>
              <LogOut />
            </div>
          </Panel>
          <Panel title={t("account.share")} hint={t("account.share.hint")}>
            <ButtonLink variant="secondary" href="/help/sharing" className="mt-4">
              {t("account.share.open")}
            </ButtonLink>
          </Panel>
          <Panel title={t("account.delete")} hint={t("account.delete.hint")}>
            <ButtonLink variant="secondary" href="/account/delete" className="mt-4">
              {t("account.delete.open")}
            </ButtonLink>
          </Panel>
        </div>
      </div>
    </Page>
  );
}
