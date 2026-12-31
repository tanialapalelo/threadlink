"use client";

import { Bookmark, Inbox, MessageSquare, Plus, Users } from "lucide-react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { useAccount } from "@/lib/account-context";
import { startSpace } from "@/lib/last-space";
import { t } from "@/lib/messages";

const tab =
  "flex min-h-16 min-w-11 flex-col items-center justify-center gap-1 text-[11px] leading-[14px] text-muted focus-visible:outline-offset-[-2px] aria-[current]:font-medium aria-[current]:text-accent";

// The way around the app on a phone. Links and Notes are of the space that
// was open last.
export function BottomNav() {
  const { me } = useAccount();
  const pathname = usePathname();
  const { spaceId, linkId } = useParams<{ spaceId?: string; linkId?: string }>();
  const id = spaceId ?? startSpace(me);
  const space = id ? `/spaces/${id}` : "/spaces";
  const tabs = [
    { href: space, label: t("nav.links"), Icon: Inbox, current: Boolean(id) && (pathname === space || Boolean(linkId)) },
    { href: "/saved", label: t("nav.saved"), Icon: Bookmark, current: pathname === "/saved" },
    { href: id ? `/share?space=${id}` : "/spaces", label: t("links.add"), Icon: Plus, current: false, add: true },
    { href: id ? `${space}/notes` : "/spaces", label: t("nav.notes"), Icon: MessageSquare, current: pathname === `${space}/notes` },
    { href: "/spaces", label: t("nav.spaces"), Icon: Users, current: pathname === "/spaces" },
  ];
  return (
    <nav
      aria-label={t("nav.label")}
      className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-5 border-t border-line bg-bg pb-[env(safe-area-inset-bottom)] desk:hidden"
    >
      {tabs.map(({ href, label, Icon, current, add }) =>
        add ? (
          <Link key={label} href={href} aria-label={label} className={tab}>
            <span className="grid h-10 w-12 place-items-center rounded-control bg-accent text-bg">
              <Icon aria-hidden strokeWidth={1.8} size={22} />
            </span>
          </Link>
        ) : (
          <Link key={label} href={href} aria-current={current ? "page" : undefined} className={tab}>
            <Icon aria-hidden strokeWidth={1.6} size={22} />
            {label}
          </Link>
        ),
      )}
    </nav>
  );
}
