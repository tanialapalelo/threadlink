"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/button";
import { LoadingFeed } from "@/components/loading";
import { ServerProblem } from "@/components/server-problem";
import type { Link } from "@/lib/links";
import { t } from "@/lib/messages";
import type { useLinks } from "@/lib/use-links";
import { useListAddress } from "./list-detail";
import { LinkRow } from "./link-row";

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="px-9 pt-24 pb-10">
      <h2 className="font-serif text-[22px] leading-tight font-medium break-words">{title}</h2>
      {children}
    </div>
  );
}

type Props = {
  list: ReturnType<typeof useLinks>;
  at: "/feed" | "/saved";
  empty: ReactNode;
  before?: ReactNode;
  words?: string[];
  links?: Link[];
  action?: (link: Link) => ReactNode;
};

// Rows of links with everything around them: loading, a problem, nothing
// there, and the next page. `links` replaces the ones of `list`.
export function LinkList({ list, at, empty, before, words, links, action }: Props) {
  const address = useListAddress(at);
  if (list.failed) return <ServerProblem onRetry={list.retry} />;
  if (!list.page) return <LoadingFeed />;
  const shown = links ?? list.page.links;
  const query = address.slice(at.length);
  return (
    <>
      {(shown.length > 0 || before) && (
        <ul aria-label={t("list.label")}>
          {before}
          {shown.map((link) => (
            <LinkRow key={link.id} link={link} href={`${at}/${link.id}${query}`} words={words} action={action?.(link)} />
          ))}
        </ul>
      )}
      {shown.length === 0 && !before && empty}
      {list.page.next && (
        <div className="px-5 py-4">
          <Button
            variant="secondary"
            className="w-full"
            onClick={list.loadMore}
            disabled={list.more === "loading" || !list.current}
          >
            {t("list.more")}
          </Button>
          {list.more === "failed" && (
            <p role="alert" className="mt-2">
              {t("error.retry")}
            </p>
          )}
        </div>
      )}
    </>
  );
}
