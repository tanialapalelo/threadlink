"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Empty } from "@/components/empty";
import { readFilters, SearchField, Select, spaceQuery, ViewSwitch, wordsOf, writeFilters } from "@/components/links/filters";
import { LinkList } from "@/components/links/link-list";
import { Page } from "@/components/shell/page";
import { useAccount } from "@/lib/account-context";
import { linkTypes } from "@/lib/links";
import { linkCount, t } from "@/lib/messages";
import { useLinks } from "@/lib/use-links";

// Looks in every space at once.
export function SearchAll() {
  const { me } = useAccount();
  const router = useRouter();
  const all = readFilters(useSearchParams());
  // The others only mean something inside one space.
  const filters = { ...all, unread: false, tag: "", from: "" };
  const query = spaceQuery(filters);
  const list = useLinks(`/links${query ? `?${query}&count=true` : ""}`);
  const total = list.page?.total ?? 0;
  const names = new Map(me.spaces.map((space) => [space.id, space.name]));

  return (
    <Page title={t("nav.search")}>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <SearchField autoFocus className="min-w-0 flex-1 basis-full desk:max-w-[560px] desk:basis-0" />
        <Select
          label={t("filter.type")}
          value={filters.type}
          onChange={(type) => router.replace(`/search${writeFilters({ ...filters, type })}`, { scroll: false })}
          options={[
            { value: "", label: t("filter.type.any") },
            ...linkTypes.map((type) => ({ value: type, label: t(`types.${type}`) })),
          ]}
        />
        <p role="status" className="ml-auto text-caption text-muted empty:hidden">
          {query && total > 0 && linkCount(total)}
        </p>
        <ViewSwitch />
      </div>
      <div className="@container">
        <LinkList
          list={list}
          hrefOf={(link) => `/spaces/${link.space_id}/links/${link.id}`}
          words={wordsOf(filters.q)}
          spaceOf={(link) => names.get(link.space_id)}
          empty={
            filters.q ? (
              <Empty title={t("search.none", { q: filters.q })} />
            ) : (
              <Empty title={t(query ? "links.empty.filter" : "links.empty")} />
            )
          }
        />
      </div>
    </Page>
  );
}
