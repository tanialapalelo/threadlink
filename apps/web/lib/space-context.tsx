"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useAccount } from "./account-context";
import { ApiError } from "./api";
import { rememberSpace } from "./last-space";
import { getNews } from "./links";
import { LiveContext, useChecks } from "./live";
import { getSpace, type Person, type Space } from "./spaces";

export type SpaceState = {
  me: Person;
  space: Space;
  /** Links from others that this person did not open yet. */
  unseen: number;
  /** After a change by this person, whose answer is the new space. */
  setSpace: (space: Space) => void;
  /** Reads everything again now, after a change by this person. */
  refresh: () => void;
};

const SpaceContext = createContext<SpaceState | null>(null);

export function useSpace(): SpaceState {
  const state = useContext(SpaceContext);
  if (!state) throw new Error("useSpace outside SpaceProvider");
  return state;
}

/** The space, or null on a page that is about all of them. */
export function useSpaceIfAny(): SpaceState | null {
  return useContext(SpaceContext);
}

type Props = {
  initial: Space;
  /** The person is not in this space anymore. */
  onGone: () => void;
  children: ReactNode;
};

// Keeps one space up to date while the page is visible.
export function SpaceProvider({ initial, onGone, children }: Props) {
  const { me, refresh: refreshAccount, arrived } = useAccount();
  const [space, setSpaceOnly] = useState(initial);
  const [unseen, setUnseen] = useState(0);
  const etag = useRef<string | null>(null);
  const id = initial.id;

  const look = useCallback(
    async (reload: boolean) => {
      try {
        const news = await getNews(id, etag.current);
        // The first answer is no news: the lists are reading the same now.
        const changed = news !== null && etag.current !== null;
        if (news) setUnseen(news.unseen);
        if (reload || changed) setSpaceOnly(await getSpace(id));
        if (news) etag.current = news.etag;
        return changed;
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) onGone();
        throw err;
      }
    },
    [id, onGone],
  );
  const live = useChecks(look, { atOnce: true });
  const { version, refresh } = live;

  // Their own list has them now.
  useEffect(() => {
    if (arrived > 0) refresh();
  }, [arrived, refresh]);
  // The list of spaces shows the same name and what is unread.
  useEffect(() => {
    if (version > 0) refreshAccount();
  }, [version, refreshAccount]);
  useEffect(() => rememberSpace(me.id, id), [me.id, id]);

  const setSpace = useCallback(
    (next: Space) => {
      setSpaceOnly(next);
      refreshAccount();
    },
    [refreshAccount],
  );

  const value = useMemo(
    () => ({ me, space, unseen, setSpace, refresh }),
    [me, space, unseen, setSpace, refresh],
  );
  return (
    <SpaceContext.Provider value={value}>
      <LiveContext.Provider value={live}>{children}</LiveContext.Provider>
    </SpaceContext.Provider>
  );
}
