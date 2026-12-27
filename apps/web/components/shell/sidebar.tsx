"use client";

import { Bookmark, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Avatar, SpaceMark } from "@/components/avatar";
import { Logo } from "@/components/logo";
import { NewSpace } from "@/components/spaces/new-space";
import { useAccount } from "@/lib/account-context";
import { t } from "@/lib/messages";
import type { SpaceSummary } from "@/lib/spaces";

const row =
  "flex min-h-9 w-full items-center gap-2.5 rounded-control px-2 text-left text-side-text transition-colors hover:bg-bg/7 focus-visible:outline-bg aria-[current]:bg-bg/14 aria-[current]:font-medium aria-[current]:text-bg";

// The way around the app on a computer.
export function Sidebar() {
  const { me } = useAccount();
  const pathname = usePathname();
  const { spaceId } = useParams<{ spaceId?: string }>();
  return (
    <nav aria-label={t("nav.label")} className="flex h-full flex-col px-3 py-4">
      <Link href="/" className="mb-5 self-start rounded-control px-2 focus-visible:outline-bg">
        <Logo />
      </Link>
      <Item href="/search" current={pathname === "/search"}>
        <Search aria-hidden strokeWidth={1.6} size={18} />
        {t("nav.search")}
      </Item>
      <Item href="/saved" current={pathname === "/saved"}>
        <Bookmark aria-hidden strokeWidth={1.6} size={18} />
        {t("nav.saved")}
      </Item>
      <h2 className="px-2 pt-6 pb-2 text-small text-side-muted">{t("nav.spaces")}</h2>
      <ul className="-mx-3 min-h-0 shrink overflow-y-auto px-3">
        {me.spaces.map((space) => (
          <li key={space.id}>
            <Item href={`/spaces/${space.id}`} current={space.id === spaceId}>
              <SpaceMark space={space} />
              <span className="min-w-0 truncate">{space.name}</span>
              <UnreadBadge space={space} className="bg-bg text-side" />
            </Item>
          </li>
        ))}
      </ul>
      <NewSpace className={`${row} shrink-0`}>
        <span className="grid w-[22px] place-items-center">
          <Plus aria-hidden strokeWidth={1.6} size={18} />
        </span>
        {t("spaces.new")}
      </NewSpace>
      <Link
        href="/account"
        aria-current={pathname.startsWith("/account") ? "page" : undefined}
        className={`${row} mt-auto shrink-0 py-2`}
      >
        <Avatar person={me} size="large" />
        <span className="min-w-0">
          <span className="block truncate text-bg">{me.name}</span>
          <span className="block text-small font-normal text-side-muted">{t("account.title")}</span>
        </span>
      </Link>
    </nav>
  );
}

function Item({ href, current, children }: { href: string; current: boolean; children: ReactNode }) {
  return (
    <Link href={href} aria-current={current ? "page" : undefined} className={row}>
      {children}
    </Link>
  );
}

/** How many links are unread in a space. Nothing when there are none. */
export function UnreadBadge({ space, className }: { space: SpaceSummary; className: string }) {
  if (!space.unseen) return null;
  return (
    <span
      className={`ml-auto grid h-5 min-w-5 shrink-0 place-items-center rounded-full px-1.5 text-small font-semibold ${className}`}
    >
      <span aria-hidden>{space.unseen > 99 ? "99+" : space.unseen}</span>
      <span className="sr-only">{t("spaces.unread", { n: String(space.unseen) })}</span>
    </span>
  );
}
