import { BackLink } from "@/components/links/list-detail";
import { NotificationSettings } from "@/components/notifications/settings";
import { t } from "@/lib/messages";

// On a computer these are also beside the Pair page.
export default function NotificationsPage() {
  return (
    <div className="pt-3 pb-8 min-[900px]:max-w-[560px]">
      <div className="px-5">
        <BackLink href="/space" />
        <h1 className="mt-1 mb-3.5 font-serif text-[26px] leading-tight font-medium">{t("notifications.title")}</h1>
      </div>
      <NotificationSettings />
    </div>
  );
}
