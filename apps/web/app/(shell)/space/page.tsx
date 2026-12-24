import { PageTitle } from "@/components/page-title";
import { t } from "@/lib/messages";
import { LogOut } from "./log-out";
import { Pair } from "./pair";

export default function SpacePage() {
  return (
    // data-wide: from 900px this page takes the list and detail columns.
    <div data-wide className="min-[900px]:max-w-[560px]">
      <PageTitle>{t("space.title")}</PageTitle>
      <Pair />
      {/* Outside Pair: logging out works even when the space does not load. */}
      <LogOut />
    </div>
  );
}
