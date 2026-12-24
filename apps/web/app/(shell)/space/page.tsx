import { PageTitle } from "@/components/page-title";
import { t } from "@/lib/messages";
import { LogOut } from "./log-out";

export default function Space() {
  return (
    <>
      <PageTitle>{t("space.title")}</PageTitle>
      <LogOut />
    </>
  );
}
