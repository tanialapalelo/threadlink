"use client";

import { Bookmark } from "lucide-react";
import { useRef, useState } from "react";
import { IconButton } from "@/components/icon-button";
import { Empty, LinkList } from "@/components/links/link-list";
import { linkTitle } from "@/components/links/thumb";
import { setSaved, type Link } from "@/lib/links";
import { t } from "@/lib/messages";
import { useSpace } from "@/lib/space-context";
import { otherName } from "@/lib/spaces";
import { useLinks } from "@/lib/use-links";
import { StaleBanner } from "../feed/banners";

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

export function Saved() {
  const { space, refresh } = useSpace();
  const list = useLinks("saved");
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
  const name = otherName(space);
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
      .then(() => setSaved(space.id, link.id, !off))
      .then(() => {
        if (!off) refresh();
      })
      .catch(() => {
        mark(!off);
        setFailed(true);
      });
  }

  return (
    <>
      <header className="border-b border-line px-5 pt-6 pb-3.5 min-[900px]:sticky min-[900px]:top-0 min-[900px]:z-[5] min-[900px]:bg-bg min-[900px]:pt-5">
        <h1 className="font-serif text-[26px] leading-[1.25] font-medium tracking-[-0.01em] min-[900px]:text-[20px]">
          {t("saved.title")}
        </h1>
        <p className="mt-0.5 text-[14px] text-muted">{name ? t("saved.hint", { name }) : t("saved.hint.alone")}</p>
      </header>
      <StaleBanner />
      {failed && (
        <p role="alert" className="border-b border-line px-5 py-3">
          {t("error.retry")}
        </p>
      )}
      <LinkList
        list={list}
        links={links}
        at="/saved"
        empty={
          <Empty title={t("saved.empty")}>
            {!space.closed && <p className="mt-1.5 text-muted">{t("saved.empty.hint")}</p>}
          </Empty>
        }
        action={
          space.closed
            ? undefined
            : (link) => {
                const off = isOff(link);
                return (
                  <IconButton
                    label={t(off ? "saved.add" : "saved.remove", { title: linkTitle(link) })}
                    onClick={() => toggle(link)}
                  >
                    <Bookmark aria-hidden strokeWidth={1.5} size={20} className={off ? "" : "fill-current"} />
                  </IconButton>
                );
              }
        }
      />
    </>
  );
}
