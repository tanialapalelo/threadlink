"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/button";
import { Empty } from "@/components/empty";
import { askAboutNotifications } from "@/components/notifications/ask";
import { linkCount, t } from "@/lib/messages";
import { useSpace } from "@/lib/space-context";
import { useLinks } from "@/lib/use-links";
import { spaceQuery, wordsOf, writeFilters, type Filters } from "./filters";
import { LinkForm } from "./link-form";
import { LinkList } from "./link-list";
import { UnsentLinks, useUnsent } from "./unsent-links";

// The links of a space that match the filters.
export function SpaceLinks({ filters }: { filters: Filters }) {
  const { space } = useSpace();
  const query = spaceQuery(filters);
  // How many there are matters once something is looked for.
  const list = useLinks(`/spaces/${space.id}/links${query && `?${query}${filters.q ? "&count=true" : ""}`}`);
  const waiting = useUnsent(space.id);
  const total = list.page?.total ?? 0;
  const address = writeFilters(filters);

  const first = list.page?.links.length === 0 && !list.failed && waiting.links.length === 0;
  const [writing, setWriting] = useState(false);

  let empty: ReactNode = null;
  if (filters.q) empty = <NoMatch filters={filters} others={list.page?.total_anywhere ?? 0} />;
  else if (filters.unread) empty = <Empty title={t("links.empty.unread")} />;
  else if (query) empty = <Empty title={t("links.empty.filter")} />;

  return (
    <>
      <p role="status" className="pb-3 text-caption text-muted empty:hidden">
        {filters.q && total > 0 && linkCount(total)}
      </p>
      {!query && (first || writing) && <FirstLink isFirst={first} onWriting={setWriting} />}
      <LinkList
        list={list}
        hrefOf={(link) => `/spaces/${space.id}/links/${link.id}${address}`}
        words={wordsOf(filters.q)}
        before={!query && waiting.links.length > 0 ? <UnsentLinks /> : undefined}
        empty={empty}
        wideWhenFew={!query}
      />
    </>
  );
}

type FirstLinkProps = { isFirst: boolean; onWriting: (writing: boolean) => void };

// The form itself, so that a new space has something to do in it. Once somebody
// writes in it, it stays when a link of somebody else arrives.
function FirstLink({ isFirst, onWriting }: FirstLinkProps) {
  const { space } = useSpace();
  useEffect(() => () => onWriting(false), [onWriting]);
  return (
    <section
      onInput={() => onWriting(true)}
      className="mb-8 mx-auto mt-2 max-w-[560px] desk:mt-10 desk:rounded-card desk:border desk:border-line desk:p-6"
    >
      <h2 className="text-title font-semibold">{t(isFirst ? "links.empty" : "links.add")}</h2>
      <p className="mt-0.5 mb-5 text-muted">
        {t(space.members.length > 1 ? "links.empty.hint" : "links.empty.alone")}
      </p>
      <LinkForm spaceId={space.id} 
        onSent={() => {
          onWriting(false);
          askAboutNotifications();
        }}
      />
    </section>
  );
}

function NoMatch({ filters, others }: { filters: Filters; others: number }) {
  const router = useRouter();
  const { space } = useSpace();
  const { q } = filters;
  const filtered = filters.unread || filters.type || filters.tag || filters.from;
  if (!filtered || !others) return <Empty title={t("search.none", { q })} />;
  return (
    <Empty title={t("search.none.filter", { q })}>
      <p className="mt-1 mb-5">{others === 1 ? t("search.others.one") : t("search.others", { n: String(others) })}</p>
      <Button
        variant="secondary"
        onClick={() =>
          router.replace(`/spaces/${space.id}${writeFilters({ q, unread: false, type: "", tag: "", from: "" })}`, {
            scroll: false,
          })
        }
      >
        {others === 1 ? t("search.all.one") : t("search.all", { n: String(others) })}
      </Button>
    </Empty>
  );
}
