"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/button";
import { Empty } from "@/components/empty";
import { linkCount, t } from "@/lib/messages";
import { useSpace } from "@/lib/space-context";
import { useLinks } from "@/lib/use-links";
import { spaceQuery, wordsOf, writeFilters, type Filters } from "./filters";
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

  let empty = (
    <Empty title={t("links.empty")}>
      <p className="mt-1">{t(space.members.length > 1 ? "links.empty.hint" : "links.empty.alone")}</p>
    </Empty>
  );
  if (filters.q) empty = <NoMatch filters={filters} others={list.page?.total_anywhere ?? 0} />;
  else if (filters.unread) empty = <Empty title={t("links.empty.unread")} />;
  else if (query) empty = <Empty title={t("links.empty.filter")} />;

  return (
    <>
      <p role="status" className="pb-3 text-caption text-muted empty:hidden">
        {filters.q && total > 0 && linkCount(total)}
      </p>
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
