"use client";

import { useEffect, useRef, useState } from "react";
import { isRefused, isSignedOut } from "./api";
import { getPage, getTags, type Page, type TagCount } from "./links";
import { useSpace } from "./space-context";

async function readPages(spaceId: string, list: string, count: number): Promise<Page> {
  let page = await getPage(spaceId, list, null);
  for (let i = 1; i < count && page.next; i++) page = join(page, await getPage(spaceId, list, page.next));
  return page;
}

// A link that moved between two pages meanwhile is shown once.
function join(page: Page, more: Page): Page {
  const known = new Set(page.links.map((l) => l.id));
  return { ...page, links: [...page.links, ...more.links.filter((l) => !known.has(l.id))], next: more.next };
}

/**
 * A list of links that follows the space. `list` is "links" or "saved", with
 * its query. While another list loads, the previous one stays, and `current`
 * is false.
 */
export function useLinks(list: string) {
  const { space, version, readFailed } = useSpace();
  const [loaded, setLoaded] = useState<{ list: string; page: Page } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [more, setMore] = useState<"idle" | "loading" | "failed">("idle");
  const pages = useRef({ list, count: 1 });

  useEffect(() => {
    let cancelled = false;
    if (pages.current.list !== list) pages.current = { list, count: 1 };
    readPages(space.id, list, pages.current.count).then(
      (page) => {
        if (cancelled) return;
        setLoaded({ list, page });
        setFailed(false);
      },
      (err: unknown) => {
        if (cancelled || isSignedOut(err)) return;
        setFailed(true);
        if (!isRefused(err)) readFailed();
      },
    );
    return () => {
      cancelled = true;
    };
  }, [space.id, list, version, attempt, readFailed]);

  async function loadMore() {
    if (!loaded?.page.next) return;
    setMore("loading");
    try {
      const next = await getPage(space.id, loaded.list, loaded.page.next);
      if (pages.current.list === loaded.list) pages.current.count++;
      // If it was read again meanwhile, that answer is newer.
      setLoaded((now) => (now === loaded ? { ...now, page: join(now.page, next) } : now));
      setMore("idle");
    } catch {
      setMore("failed");
    }
  }

  const current = loaded?.list === list;
  return {
    page: loaded?.page ?? null,
    current,
    /** Nothing to show, because it did not load. */
    failed: failed && !current,
    retry: () => {
      setFailed(false);
      setAttempt((n) => n + 1);
    },
    more,
    loadMore,
  };
}

/** The tags of the space, most used first. Null until they load. */
export function useTags() {
  const { space, version, readFailed } = useSpace();
  const [tags, setTags] = useState<TagCount[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getTags(space.id).then(
      (list) => {
        if (cancelled) return;
        setTags(list);
        setFailed(false);
      },
      (err: unknown) => {
        if (cancelled || isSignedOut(err)) return;
        setFailed(true);
        if (!isRefused(err)) readFailed();
      },
    );
    return () => {
      cancelled = true;
    };
  }, [space.id, version, attempt, readFailed]);

  return {
    tags,
    failed: failed && !tags,
    retry: () => {
      setFailed(false);
      setAttempt((n) => n + 1);
    },
  };
}
