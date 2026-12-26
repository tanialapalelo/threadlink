"use client";

import { t } from "@/lib/messages";
import { useOnline } from "@/lib/online";
import { Banner } from "./banner";

export function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return <Banner>{t("offline.banner")}</Banner>;
}
