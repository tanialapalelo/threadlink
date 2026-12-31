"use client";

import { useEffect, useRef, useState } from "react";
import { isRefused, isSignedOut } from "./api";
import { getPage, getRecentNotes, getTags, type Page } from "./links";
import { useLive } from "./live";

async function readPages(list: string, count: number): Promise<Page> {
  let page = await getPage(list, null);
  for (let i = 1; i < count && page.next; i++) page = join(page, await getPage(list, page.next));
  return page;
}

// A link that moved between two pages meanwhile is shown once.
function join(page: Page, more: Page): Page {
  const known = new Set(page.links.map((l) => l.id));
  return { ...page, links: [...page.links, ...more.links.filter((l) => !known.has(l.id))], next: more.next };
}

/**
 * A list of links that stays up to date. `list` is its address at the API,
 * with the query. While another list loads, the previous one stays, and
 * `current` is false.
 */
export function useLinks(list: string) {
  const { version, readFailed } = useLive();
  const [loaded, setLoaded] = useState<{ list: string; page: Page } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [more, setMore] = useState<"idle" | "loading" | "failed">("idle");
  const pages = useRef({ list, count: 1 });

  useEffect(() => {
    let cancelled = false;
    if (pages.current.list !== list) pages.current = { list, count: 1 };
    readPages(list, pages.current.count).then(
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
  }, [list, version, attempt, readFailed]);

  async function loadMore() {
    if (!loaded?.page.next) return;
    setMore("loading");
    try {
      const next = await getPage(loaded.list, loaded.page.next);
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

// Something of a space that stays up to date. `value` is null until it loads.
function useRead<T>(spaceId: string, read: (spaceId: string) => Promise<T>) {
  const { version, readFailed } = useLive();
  const [loaded, setLoaded] = useState<{ spaceId: string; value: T } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    read(spaceId).then(
      (value) => {
        if (cancelled) return;
        setLoaded({ spaceId, value });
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
  }, [spaceId, read, version, attempt, readFailed]);

  const value = loaded?.spaceId === spaceId ? loaded.value : null;
  return {
    value,
    failed: failed && value === null,
    retry: () => {
      setFailed(false);
      setAttempt((n) => n + 1);
    },
  };
}

/** The tags of a space, most used first. */
export function useTags(spaceId: string) {
  const { value: tags, ...rest } = useRead(spaceId, getTags);
  return { tags, ...rest };
}

/** The notes written last in a space, newest first. */
export function useRecentNotes(spaceId: string) {
  const { value: notes, ...rest } = useRead(spaceId, getRecentNotes);
  return { notes, ...rest };
}
