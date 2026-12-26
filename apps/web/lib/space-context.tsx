"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ApiError, isSignedOut } from "./api";
import { getNews } from "./links";
import { getSpace, type Person, type Space } from "./spaces";

const CHECK_EVERY_MS = 30_000;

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
  const id = initial.id;

  const check = useCallback(
    async (reload: boolean) => {
      if (reload || wanted.current === "no") wanted.current = reload ? "reload" : "check";
      if (running.current) return;
      running.current = true;
      try {
        while (wanted.current !== "no") {
          const force = wanted.current === "reload";
          wanted.current = "no";
          const first = etag.current === null;
          const news = await getNews(id, etag.current);
          if (news) {
            if (!first || force) setSpace(await getSpace(id));
            etag.current = news.etag;
            setUnseen(news.unseen);
          }
          // The first answer is no news: the lists are reading the same now.
          if (force || (news && !first)) setVersion((v) => v + 1);
          setStale(false);
        }
      } catch (err) {
        wanted.current = "no";
        if (err instanceof ApiError && err.status === 404) onGone();
        else if (!isSignedOut(err)) setStale(true);
      }
      running.current = false;
    },
    [id, onGone],
  );

  useEffect(() => {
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
    () => ({ me, space, unseen, stale, version, setSpace, refresh: () => void check(true) }),
    [me, space, unseen, stale, version, check],
  );
  return <SpaceContext.Provider value={value}>{children}</SpaceContext.Provider>;
}
