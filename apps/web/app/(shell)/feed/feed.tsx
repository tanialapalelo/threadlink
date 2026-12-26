"use client";

import { Search as SearchIcon } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { AddLink } from "@/components/links/add-link";
import { Empty, LinkList } from "@/components/links/link-list";
import { BackLink } from "@/components/links/list-detail";
import { UnsentLinks, useSendWaiting, useUnsent } from "@/components/links/unsent-links";
import { t } from "@/lib/messages";
import { useSpace } from "@/lib/space-context";
import { otherName, spaceName } from "@/lib/spaces";
import { useLinks, useTags } from "@/lib/use-links";
import { ClosedBanner, StaleBanner } from "./banners";
import { Search } from "./search";
import { Tags } from "./tags";

// What the list shows is in the address, so Back and a reload keep it.
export function Feed() {
  const params = useSearchParams();
  const [editing, setEditing] = useState(false);
  useSendWaiting();
  const view = params.get("view");
  const tag = params.get("tag");

  if (view === "search") return <Search />;
  if (tag) return <TagLinks key={tag} id={tag} />;
  if (view === "tags") {
    return (
      <>
        <Header view="tags" end={<EditButton editing={editing} onChange={setEditing} />} />
        <Tags editing={editing} />
      </>
    );
  }
  const unseen = view === "unseen";
  return (
    <>
      <Header view={unseen ? "unseen" : "all"} />
      <Links key={String(unseen)} unseen={unseen} />
      <AddLink />
    </>
  );
}

function Header({ view, end }: { view: "all" | "unseen" | "tags"; end?: ReactNode }) {
  const { space, unseen } = useSpace();
  const segments = [
    { id: "all", href: "/feed", label: t("feed.all") },
    {
      id: "unseen",
      href: "/feed?view=unseen",
      label: unseen ? t("feed.unseen.count", { n: String(unseen) }) : t("feed.unseen"),
    },
    { id: "tags", href: "/feed?view=tags", label: t("feed.tags") },
  ];
  return (
    <header className="min-[900px]:sticky min-[900px]:top-0 min-[900px]:z-[5] min-[900px]:bg-bg">
      <div className="flex items-center justify-between gap-2 pt-6 pr-2 pl-5 min-[900px]:pt-4">
        <h1 className="truncate font-serif text-[26px] leading-[1.25] font-medium tracking-[-0.01em] min-[900px]:text-[20px]">
          {spaceName(space)}
        </h1>
        <Link
          href="/feed?view=search"
          aria-label={t("feed.search")}
          className="grid size-11 shrink-0 place-items-center rounded-input focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink"
        >
          <SearchIcon aria-hidden strokeWidth={1.5} size={20} />
        </Link>
      </div>
      <nav aria-label={t("feed.segments")} className="flex gap-[22px] border-b border-line px-5 text-muted">
        {segments.map(({ id, href, label }) => (
          <Link
            key={id}
            href={href}
            aria-current={id === view ? "page" : undefined}
            className="flex min-h-11 min-w-8 items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink aria-[current=page]:font-medium aria-[current=page]:text-ink aria-[current=page]:shadow-[inset_0_-2px_var(--color-ink)]"
          >
            {label}
          </Link>
        ))}
        {end}
      </nav>
      <ClosedBanner />
      <StaleBanner />
    </header>
  );
}

function EditButton({ editing, onChange }: { editing: boolean; onChange: (editing: boolean) => void }) {
  const { space } = useSpace();
  const { tags } = useTags();
  if (space.closed || (!tags?.length && !editing)) return null;
  return (
    <button
      type="button"
      onClick={() => onChange(!editing)}
      className={`ml-auto min-h-11 min-w-11 text-right focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink ${editing ? "font-medium text-ink" : ""}`}
    >
      {t(editing ? "tags.done" : "tags.edit")}
    </button>
  );
}

function Links({ unseen }: { unseen: boolean }) {
  const { space } = useSpace();
  const list = useLinks(unseen ? "links?unseen=true" : "links");
  const { links: waiting } = useUnsent();
  const name = otherName(space);
  return (
    <LinkList
      list={list}
      at="/feed"
      before={!unseen && waiting.length > 0 ? <UnsentLinks /> : undefined}
      empty={
        unseen ? (
          <Empty title={t("unseen.empty")} />
        ) : (
          <Empty title={t("feed.empty")}>
            {!space.closed && (
              <p className="mt-1.5 text-muted">{name ? t("feed.empty.hint", { name }) : t("feed.empty.alone")}</p>
            )}
          </Empty>
        )
      }
    />
  );
}

function TagLinks({ id }: { id: string }) {
  const list = useLinks(`links?tag=${encodeURIComponent(id)}`);
  const { tags } = useTags();
  const name = tags?.find((tag) => tag.id === id)?.name;
  return (
    <>
      <header className="flex items-center gap-1 border-b border-line px-5 pt-5 pb-2 min-[900px]:sticky min-[900px]:top-0 min-[900px]:z-[5] min-[900px]:bg-bg min-[900px]:pt-3">
        <BackLink href="/feed?view=tags" />
        <h1 className="min-h-8 truncate font-serif text-[26px] leading-[1.25] font-medium min-[900px]:text-[20px]">{name}</h1>
      </header>
      <StaleBanner />
      <LinkList list={list} at="/feed" empty={<Empty title={t("tag.empty")} />} />
    </>
  );
}
