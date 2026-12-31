"use client";

import { useLive } from "@/lib/live";
import { t } from "@/lib/messages";
import { useOnline } from "@/lib/online";
import { Banner } from "./banner";

// Without a connection the offline banner already says why.
export function StaleBanner() {
  const { stale } = useLive();
  const online = useOnline();
  if (!stale || !online) return null;
  return <Banner>{t("stale.banner")}</Banner>;
}
