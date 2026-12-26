import { PageTitle } from "@/components/page-title";
import { NotificationSettings } from "@/components/notifications/settings";
import { t } from "@/lib/messages";
import { LogOut } from "./log-out";
import { Pair } from "./pair";
import { SpaceLinks } from "./space-links";

export default function SpacePage() {
  return (
    <div className="pb-8 min-[900px]:max-w-[900px] min-[900px]:px-4">
      <PageTitle>{t("space.title")}</PageTitle>
      <div className="min-[900px]:grid min-[900px]:grid-cols-2 min-[900px]:gap-8">
        <div className="min-w-0">
          <Pair />
          <SpaceLinks before />
          <LogOut />
          <SpaceLinks />
        </div>
        {/* A phone has a page of its own for these. */}
        <section aria-labelledby="notifications" className="hidden min-w-0 min-[900px]:block">
          <h2 id="notifications" className="px-5 pt-6 pb-3.5 font-medium">
            {t("notifications.title")}
          </h2>
          <NotificationSettings />
        </section>
      </div>
    </div>
  );
}
