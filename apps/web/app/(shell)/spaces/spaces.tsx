"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { Avatar, SpaceMark } from "@/components/avatar";
import { Empty } from "@/components/empty";
import { Page } from "@/components/shell/page";
import { UnreadBadge } from "@/components/shell/sidebar";
import { NewSpace } from "@/components/spaces/new-space";
import { useAccount } from "@/lib/account-context";
import { t } from "@/lib/messages";

// All spaces of the person. On a phone this takes the place of the sidebar.
export function Spaces() {
  const { me } = useAccount();
  return (
    <Page
      title={t("nav.spaces")}
      end={
        <NewSpace className="inline-flex min-h-11 items-center gap-2 rounded-control border border-accent bg-accent px-3.5 font-medium text-bg transition-colors hover:bg-accent-strong desk:min-h-9">
          <Plus aria-hidden strokeWidth={1.6} size={18} />
          {t("spaces.new")}
        </NewSpace>
      }
    >
      {me.spaces.length === 0 && (
        <Empty title={t("spaces.empty")}>
          <p className="mt-1">{t("spaces.new.body")}</p>
        </Empty>
      )}
      <ul className="grid gap-3 desk:grid-cols-[repeat(auto-fill,minmax(280px,1fr))]">
        {me.spaces.map((space) => (
          <li key={space.id}>
            <Link
              href={`/spaces/${space.id}`}
              className="flex min-h-16 items-center gap-3 rounded-card border border-line px-4 py-3 transition-colors hover:border-field"
            >
              <SpaceMark space={space} className="size-9 text-card" />
              <span className="min-w-0">
                <span className="block truncate text-card font-medium">{space.name}</span>
                <span className="block text-caption text-muted">
                  {space.members === 1 ? t("people.one") : t("people.count", { n: String(space.members) })}
                </span>
              </span>
              <UnreadBadge space={space} className="bg-accent text-bg" />
            </Link>
          </li>
        ))}
      </ul>
      <Link
        href="/account"
        className="mt-6 flex min-h-14 items-center gap-3 rounded-card bg-soft px-4 py-2.5 desk:hidden"
      >
        <Avatar person={me} size="large" />
        <span className="min-w-0">
          <span className="block truncate font-medium">{me.name}</span>
          <span className="block text-caption text-muted">{t("account.title")}</span>
        </span>
      </Link>
    </Page>
  );
}
