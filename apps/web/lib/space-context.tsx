"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ApiError, isSignedOut } from "./api";
import { getNews } from "./links";
import { getSpace, type Person, type Space } from "./spaces";

const CHECK_EVERY_MS = 30_000;
// The first check normally runs together with the first lists. Later than this,
// as in a tab opened in the background, those lists may be older.
const TOGETHER_MS = 3_000;

export type SpaceState = {
  me: Person;
  space: Space;
  /** Links from the other person that were not opened yet. */
  unseen: number;
  /** The last check for changes failed. What is on screen may be old. */
  stale: boolean;
  /** Goes up when something in the space changed: read again what is shown. */
  version: number;
  /** After a change by this person, whose answer is the new space. */
  setSpace: (space: Space) => void;
  /** Reads everything again now, after a change by this person. */
  refresh: () => void;
  /** A list could not be read. It is tried again with the next check. */
  readFailed: () => void;
};

const SpaceContext = createContext<SpaceState | null>(null);

export function useSpace(): SpaceState {
  const state = useContext(SpaceContext);
  if (!state) throw new Error("useSpace outside SpaceGate");
  return state;
}

type Props = {
  me: Person;
  initial: Space;
  /** The person is not in this space anymore. */
  onGone: () => void;
  children: ReactNode;
};

// Keeps one space up to date while the page is visible.
export function SpaceProvider({ me, initial, onGone, children }: Props) {
  const [space, setSpace] = useState(initial);
  const [unseen, setUnseen] = useState(0);
  const [stale, setStale] = useState(false);
  const [version, setVersion] = useState(0);
  const etag = useRef<string | null>(null);
  // One check at a time. A request for another one while it runs is done after it.
  const running = useRef(false);
  const wanted = useRef<"no" | "check" | "reload">("no");
  // What is on screen misses something, so the next good check reads it again.
  const behind = useRef(false);
  const started = useRef<number | null>(null);
  const id = initial.id;

  const check = useCallback(
    async (reload: boolean) => {
      if (reload || wanted.current === "no") wanted.current = reload ? "reload" : "check";
      if (running.current) return;
      running.current = true;
      try {
        while (wanted.current !== "no") {
          const first = etag.current === null;
          const late = first && Date.now() - (started.current ?? 0) > TOGETHER_MS;
          const force = wanted.current === "reload" || behind.current || late;
          wanted.current = "no";
          // A list that fails from here on counts for the next check.
          behind.current = false;
          const news = await getNews(id, etag.current);
          if (news) setUnseen(news.unseen);
          if (force || (news && !first)) setSpace(await getSpace(id));
          if (news) etag.current = news.etag;
          // The first answer is no news: the lists are reading the same now.
          if (force || (news && !first)) setVersion((v) => v + 1);
          setStale(false);
        }
      } catch (err) {
        wanted.current = "no";
        if (err instanceof ApiError && err.status === 404) onGone();
        else if (!isSignedOut(err)) {
          behind.current = true;
          setStale(true);
        }
      }
      running.current = false;
    },
    [id, onGone],
  );

  const refresh = useCallback(() => void check(true), [check]);
  const readFailed = useCallback(() => {
    behind.current = true;
    setStale(true);
  }, []);

  useEffect(() => {
    started.current ??= Date.now();
    const checkIfVisible = () => {
      if (document.visibilityState === "visible") void check(false);
    };
    checkIfVisible();
    const timer = setInterval(checkIfVisible, CHECK_EVERY_MS);
    document.addEventListener("visibilitychange", checkIfVisible);
    window.addEventListener("online", checkIfVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", checkIfVisible);
      window.removeEventListener("online", checkIfVisible);
    };
  }, [check]);

  const value = useMemo(
    () => ({ me, space, unseen, stale, version, setSpace, refresh, readFailed }),
    [me, space, unseen, stale, version, refresh, readFailed],
  );
  return <SpaceContext.Provider value={value}>{children}</SpaceContext.Provider>;
}
