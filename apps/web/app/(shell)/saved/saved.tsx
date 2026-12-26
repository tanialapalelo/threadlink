"use client";

import { Bookmark } from "lucide-react";
import { useState } from "react";
import { IconButton } from "@/components/icon-button";
import { Empty, LinkList } from "@/components/links/link-list";
import { linkTitle } from "@/components/links/thumb";
import { setSaved, type Link } from "@/lib/links";
import { t } from "@/lib/messages";
import { useSpace } from "@/lib/space-context";
import { otherName } from "@/lib/spaces";
import { useLinks } from "@/lib/use-links";
import { StaleBanner } from "../feed/banners";

type Removed = { link: Link; after: string | null };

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
  const { space } = useSpace();
  const list = useLinks("saved");
  // Taken off, but still on screen until this page is left: a mistaken tap can
  // be undone.
  const [removed, setRemoved] = useState<Removed[]>([]);
  const [failed, setFailed] = useState(false);
  const name = otherName(space);
  const links = withRemoved(list.page?.links ?? [], removed);

  async function toggle(link: Link) {
    const off = removed.some((r) => r.link.id === link.id);
    const before = removed;
    setFailed(false);
    if (off) setRemoved(removed.filter((r) => r.link.id !== link.id));
    else {
      const at = links.findIndex((l) => l.id === link.id);
      setRemoved([...removed, { link, after: links[at - 1]?.id ?? null }]);
    }
    try {
      await setSaved(space.id, link.id, off);
    } catch {
      setRemoved(before);
      setFailed(true);
    }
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
                const off = removed.some((r) => r.link.id === link.id);
                return (
                  <IconButton
                    label={t(off ? "saved.add" : "saved.remove", { title: linkTitle(link) })}
                    onClick={() => void toggle(link)}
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
