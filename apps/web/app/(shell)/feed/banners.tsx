"use client";

import Link from "next/link";
import { Banner } from "@/components/banner";
import { t } from "@/lib/messages";
import { useOnline } from "@/lib/online";
import { useSpace } from "@/lib/space-context";
import { firstName } from "@/lib/spaces";
import { day } from "@/lib/when";

// After the other person left: the space can only be read.
export function ClosedBanner() {
  const { space } = useSpace();
  if (!space.closed || !space.left) return null;
  const name = space.left.name ? firstName(space.left.name) : t("person.other");
  return (
    <Banner>
      {t("closed.banner", { name, date: day(new Date(space.left.at)) })}{" "}
      <Link href="/space/leave" className="underline underline-offset-3 focus-visible:outline-2 focus-visible:outline-ink">
        {t("closed.leave")}
      </Link>
    </Banner>
  );
}

// Without a connection the offline banner already says why.
export function StaleBanner() {
  const { stale } = useSpace();
  const online = useOnline();
  if (!stale || !online) return null;
  return <Banner>{t("stale.banner")}</Banner>;
}
