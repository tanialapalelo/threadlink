"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { t } from "@/lib/messages";
import { useSpace } from "@/lib/space-context";

// The rows of the Pair page that open another one, before and after Log out.
export function SpaceLinks({ before = false }: { before?: boolean }) {
  const { space } = useSpace();
  if (before) {
    if (space.closed) return null;
    return (
      <div className="min-[900px]:hidden">
        <Row href="/space/notifications">{t("space.notifications")}</Row>
        <Row href="/help/sharing">{t("space.share")}</Row>
      </div>
    );
  }
  return (
    <>
      <Row href="/space/leave">{t("space.leave")}</Row>
      <Row href="/space/delete-account">{t("space.delete")}</Row>
    </>
  );
}

function Row({ href, children }: { href: string; children: string }) {
  return (
    <div className="mx-5 border-t border-line">
      <Link
        href={href}
        className="flex min-h-14 items-center justify-between py-2.5 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        {children}
        <ChevronRight aria-hidden strokeWidth={1.5} size={20} className="text-muted" />
      </Link>
    </div>
  );
}
