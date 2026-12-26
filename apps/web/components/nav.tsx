"use client";

import { Bookmark, Inbox, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { t, type MessageKey } from "@/lib/messages";

const tabs: { href: string; label: MessageKey; Icon: typeof Inbox }[] = [
  { href: "/feed", label: "nav.feed", Icon: Inbox },
  { href: "/saved", label: "nav.saved", Icon: Bookmark },
  { href: "/space", label: "nav.pair", Icon: Users },
];

// One list of links: a bottom tab bar on a phone, the rail from 900px.
export function Nav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label={t("nav.label")}
      className="fixed inset-x-0 bottom-0 z-10 flex border-t border-line bg-bg pb-[env(safe-area-inset-bottom)] min-[900px]:static min-[900px]:overflow-y-auto min-[900px]:flex-col min-[900px]:gap-1 min-[900px]:border-t-0 min-[900px]:border-r min-[900px]:px-3 min-[900px]:py-5"
    >
      <span className="mx-2.5 mb-5 hidden font-serif text-[19px] leading-none font-medium min-[900px]:block">
        {t("app.name")}
      </span>
      {tabs.map(({ href, label, Icon }) => (
        <Link
          key={href}
          href={href}
          aria-current={pathname === href || pathname.startsWith(`${href}/`) ? "page" : undefined}
          className="flex min-h-14 min-w-11 flex-1 flex-col items-center justify-center gap-1 rounded-control px-2 text-caption text-muted focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink aria-[current=page]:font-medium aria-[current=page]:text-ink min-[900px]:min-h-11 min-[900px]:flex-none min-[900px]:flex-row min-[900px]:justify-start min-[900px]:gap-3 min-[900px]:px-2.5 min-[900px]:text-body min-[900px]:aria-[current=page]:bg-ink/7"
        >
          <Icon aria-hidden strokeWidth={1.5} size={22} />
          {t(label)}
        </Link>
      ))}
    </nav>
  );
}
