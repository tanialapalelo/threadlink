"use client";

import { Bookmark } from "lucide-react";
import { useRef, useState } from "react";
import { Empty } from "@/components/empty";
import { IconButton } from "@/components/icon-button";
import { ViewSwitch } from "@/components/links/filters";
import { LinkList } from "@/components/links/link-list";
import { linkTitle } from "@/components/links/thumb";
import { Problem } from "@/components/problem";
import { Page } from "@/components/shell/page";
import { useAccount } from "@/lib/account-context";
import { setSaved, type Link } from "@/lib/links";
import { t } from "@/lib/messages";
import { useLinks } from "@/lib/use-links";

/** `off` is false after it was put back, until the list has it again. */
type Removed = { link: Link; after: string | null; off: boolean };

/** The list with the links that were just taken off it, each in its old place. */
export function withRemoved(links: Link[], removed: Removed[]): Link[] {
  const shown = [...links];
  for (const { link, after } of removed) {
    if (shown.some((l) => l.id === link.id)) continue;
    shown.splice(shown.findIndex((l) => l.id === after) + 1, 0, link);
  }
  return shown;
}

// What this person saved, from all their spaces.
export function Saved() {
  const { me, refresh } = useAccount();
  const list = useLinks("/saved");
  const names = new Map(me.spaces.map((space) => [space.id, space.name]));
  // Taken off, but still on screen until this page is left: a mistaken tap can
  // be undone.
  const [removed, setRemoved] = useState<Removed[]>([]);
  const [failed, setFailed] = useState(false);
  // Once the list has a link again that was put back, the list decides.
  const [read, setRead] = useState(list.page);
  if (read !== list.page) {
    setRead(list.page);
    setRemoved((now) => now.filter((r) => r.off || !list.page?.links.some((l) => l.id === r.link.id)));
  }
  const links = withRemoved(list.page?.links ?? [], removed);
  const isOff = (link: Link) => removed.some((r) => r.link.id === link.id && r.off);
  // One change after the other, so the last tap wins.
  const saving = useRef<Promise<unknown>>(Promise.resolve());

  function toggle(link: Link) {
    const off = !isOff(link);
    const mark = (value: boolean) =>
      setRemoved((now) => {
        if (now.some((r) => r.link.id === link.id)) {
          return now.map((r) => (r.link.id === link.id ? { ...r, off: value } : r));
        }
        const at = links.findIndex((l) => l.id === link.id);
        return [...now, { link, after: links[at - 1]?.id ?? null, off: value }];
      });
    setFailed(false);
    mark(off);
    saving.current = saving.current
      .then(() => setSaved(link.space_id, link.id, !off))
      .then(() => {
        if (!off) refresh();
      })
      .catch(() => {
        mark(!off);
        setFailed(true);
      });
  }

  return (
    <Page title={t("nav.saved")} end={<ViewSwitch />}>
      <p className="mb-4 text-muted">{t("saved.hint")}</p>
      {failed && <Problem className="mb-4">{t("error.retry")}</Problem>}
      <div className="@container">
        <LinkList
          list={list}
          links={links}
          hrefOf={(link) => `/spaces/${link.space_id}/links/${link.id}`}
          spaceOf={(link) => names.get(link.space_id)}
          empty={
            <Empty title={t("saved.empty")}>
              <p className="mt-1">{t("saved.empty.hint")}</p>
            </Empty>
          }
          action={(link) => {
            const off = isOff(link);
            return (
              <IconButton
                label={t(off ? "saved.add" : "saved.remove", { title: linkTitle(link) })}
                onClick={() => toggle(link)}
              >
                <Bookmark aria-hidden strokeWidth={1.6} size={18} className={off ? "" : "fill-current text-accent"} />
              </IconButton>
            );
          }}
        />
      </div>
    </Page>
  );
}
