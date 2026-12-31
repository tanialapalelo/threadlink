"use client";

import { Search, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { Avatars } from "@/components/avatar";
import { ButtonLink } from "@/components/button";
import { iconShape } from "@/components/icon-button";
import { AddLink } from "@/components/links/add-link";
import { FilterRow, readFilters, SearchField, spaceQuery } from "@/components/links/filters";
import { SpaceLinks } from "@/components/links/space-links";
import { MemberList } from "@/components/spaces/member-list";
import { Invite, InviteStrip } from "@/components/spaces/invite";
import { NotesList } from "@/components/spaces/notes-list";
import { bar } from "@/components/shell/page";
import { StaleBanner } from "@/components/stale-banner";
import { focusTitle } from "@/lib/focus";
import { t } from "@/lib/messages";
import { useSpace } from "@/lib/space-context";
import { useRecentNotes } from "@/lib/use-links";

// A space: its links, and beside them the open one or the latest notes. From
// 1400px both have a column. Below that the open link lies over the list, and
// on a phone it covers the page.
export function SpaceHome({ children }: { children: ReactNode }) {
  const { space } = useSpace();
  const { linkId } = useParams();
  const open = Boolean(linkId);
  const list = useRef<HTMLDivElement>(null);
  const last = useRef(linkId);
  useEffect(() => {
    const closed = !linkId && last.current;
    last.current = linkId;
    // The panel took the focus with it: back to the link it showed.
    if (!closed || document.activeElement !== document.body) return;
    const link = list.current?.querySelector<HTMLElement>(`a[href*="/links/${closed}"]`);
    if (link) link.focus();
    else focusTitle();
  }, [linkId]);
  const filters = readFilters(useSearchParams());
  const alone = space.members.length === 1;
  return (
    <div className="flex min-h-0 flex-1 flex-col wide:grid wide:grid-cols-[minmax(0,1fr)_368px]">
      <div className={`flex min-w-0 flex-1 flex-col desk:min-h-0 ${open ? "max-desk:invisible" : ""}`}>
        <TopBar />
        <StaleBanner />
        <FilterRow filters={filters} />
        <div ref={list} className="@container min-h-0 flex-1 px-4 pt-1 pb-6 desk:overflow-y-auto desk:px-6 desk:pb-10">
          {alone && !spaceQuery(filters) && <InviteStrip />}
          <SpaceLinks filters={filters} />
        </div>
      </div>
      <aside
        aria-label={t(open ? "detail.label" : "space.about")}
        className={`min-h-0 overflow-y-auto border-line bg-bg wide:block wide:border-l ${
          open
            ? "fixed inset-0 z-20 overscroll-contain desk:left-auto desk:w-[400px] desk:border-l desk:shadow-2xl desk:shadow-side/25 wide:static wide:w-auto wide:shadow-none"
            : "hidden"
        }`}
      >
        {open ? children : <Beside />}
      </aside>
    </div>
  );
}

function TopBar() {
  const { space } = useSpace();
  const members = `/spaces/${space.id}/members`;
  return (
    <header className={bar}>
      <h1 tabIndex={-1} className="outline-none min-w-0 truncate text-title font-semibold">{space.name}</h1>
      <Link
        href={members}
        className="flex min-h-11 shrink-0 items-center rounded-control px-1 max-desk:ml-auto desk:min-h-9"
        title={t("members.title")}
      >
        <span className="sr-only">{t("members.title")}: </span>
        <Avatars people={space.members} max={4} />
      </Link>
      <Link href="/search" aria-label={t("nav.search")} className={`-mr-2 -ml-2 desk:hidden ${iconShape}`}>
        <Search aria-hidden strokeWidth={1.6} size={20} />
      </Link>
      <div className="ml-auto hidden min-w-0 flex-1 items-center justify-end gap-2 desk:flex">
        <SearchField className="mr-2 w-full max-w-[320px] min-w-[120px]" />
        <Invite>
          <UserPlus aria-hidden strokeWidth={1.6} size={18} />
          {t("invite.open")}
        </Invite>
        <AddLink />
      </div>
    </header>
  );
}

// What there is to see while no link is open.
function Beside() {
  const { space } = useSpace();
  const { notes } = useRecentNotes(space.id);
  if (!notes) return null;
  const talk = notes.length > 0 && space.members.length > 1;
  return (
    <div className="p-5">
      <div className="mb-2 flex min-h-9 items-center justify-between gap-3">
        <h2 className="text-card font-semibold">{t(talk ? "notes.latest" : "members.title")}</h2>
        <ButtonLink variant="secondary" href={`/spaces/${space.id}/members`}>
          <Users aria-hidden strokeWidth={1.6} size={18} />
          {talk ? t("members.count", { n: String(space.members.length) }) : t("members.manage")}
        </ButtonLink>
      </div>
      {talk ? <NotesList notes={notes} /> : <MemberList />}
    </div>
  );
}
