"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/button";
import { Loading } from "@/components/loading";
import { Problem } from "@/components/problem";
import { ServerProblem } from "@/components/server-problem";
import type { Link } from "@/lib/links";
import { useListView } from "@/lib/list-view";
import { t } from "@/lib/messages";
import type { useLinks } from "@/lib/use-links";
import { LinkCard, LinkRow } from "./link-item";

type Props = {
  list: ReturnType<typeof useLinks>;
  /** The page of a link. */
  hrefOf: (link: Link) => string;
  empty: ReactNode;
  /** Cards or rows of its own, before the links. */
  before?: ReactNode;
  words?: string[];
  /** Replaces the links of `list`. */
  links?: Link[];
  action?: (link: Link) => ReactNode;
  /** The name of the space, in a list from all of them. */
  spaceOf?: (link: Link) => string | undefined;
  /** One or two links get a card over the whole width. */
  wideWhenFew?: boolean;
};

// Links with everything around them: loading, a problem, nothing there, and
// the next page. Put it in an element with the class @container.
export function LinkList({ list, hrefOf, empty, before, words, links, action, spaceOf, wideWhenFew = false }: Props) {
  const [view] = useListView();
  if (list.failed) return <ServerProblem onRetry={list.retry} />;
  if (!list.page) return <Loading cards />;
  const shown = links ?? list.page.links;
  const few = wideWhenFew && shown.length < 3 && !before;
  const Item = view === "rows" ? LinkRow : LinkCard;
  return (
    <>
      {(shown.length > 0 || before) && (
        <ul
          aria-label={t("list.label")}
          aria-busy={!list.current}
          className={
            view === "rows"
              ? "max-desk:grid max-desk:gap-4"
              : few
                ? "grid max-w-[1080px] gap-5"
                : "grid gap-4 desk:grid-cols-[repeat(auto-fill,minmax(256px,1fr))] desk:gap-5"
          }
        >
          {before}
          {shown.map((link) => (
            <Item
              key={link.id}
              link={link}
              href={hrefOf(link)}
              words={words}
              action={action?.(link)}
              space={spaceOf?.(link)}
              wide={few}
            />
          ))}
        </ul>
      )}
      {shown.length === 0 && !before && empty}
      {list.page.next && (
        <div className="flex flex-col items-center gap-2 pt-6">
          <Button variant="secondary" onClick={list.loadMore} disabled={list.more === "loading" || !list.current}>
            {t("list.more")}
          </Button>
          {list.more === "failed" && <Problem>{t("error.retry")}</Problem>}
        </div>
      )}
    </>
  );
}
