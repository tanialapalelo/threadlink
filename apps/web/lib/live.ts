"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { isSignedOut } from "./api";

const CHECK_EVERY_MS = 30_000;
// The first check normally runs together with the first lists. Later than this,
// as in a tab opened in the background, those lists may be older.
const TOGETHER_MS = 3_000;

export type Live = {
  /** Goes up when something changed: read again what is shown. */
  version: number;
  /** The last check for changes failed. What is on screen may be old. */
  stale: boolean;
  /** Reads everything again now, after a change by this person. */
  refresh: () => void;
  /** A list could not be read. It is tried again with the next check. */
  readFailed: () => void;
};

export const LiveContext = createContext<Live | null>(null);

/** What the page is kept up to date with: its space, or all of them. */
export function useLive(): Live {
  const live = useContext(LiveContext);
  if (!live) throw new Error("useLive outside a provider");
  return live;
}

/**
 * Looks for changes while the page is visible. `look` answers whether there
 * were any; with `reload` it reads everything again. It must not change
 * between renders.
 */
export function useChecks(look: (reload: boolean) => Promise<boolean>, { atOnce }: { atOnce: boolean }): Live {
  const [stale, setStale] = useState(false);
  const [version, setVersion] = useState(0);
  // One check at a time. A request for another one while it runs is done after it.
  const running = useRef(false);
  const wanted = useRef<"no" | "check" | "reload">("no");
  // What is on screen misses something, so the next good check reads it again.
  const behind = useRef(false);
  const started = useRef<number | null>(null);
  const looked = useRef(!atOnce);

  const check = useCallback(
    async (reload: boolean) => {
      if (reload || wanted.current === "no") wanted.current = reload ? "reload" : "check";
      if (running.current) return;
      running.current = true;
      try {
        while (wanted.current !== "no") {
          const late = !looked.current && Date.now() - (started.current ?? 0) > TOGETHER_MS;
          const force = wanted.current === "reload" || behind.current || late;
          wanted.current = "no";
          // A list that fails from here on counts for the next check.
          behind.current = false;
          const changed = await look(force);
          looked.current = true;
          if (changed || force) setVersion((v) => v + 1);
          setStale(false);
        }
      } catch (err) {
        wanted.current = "no";
        if (!isSignedOut(err)) {
          behind.current = true;
          setStale(true);
        }
      }
      running.current = false;
    },
    [look],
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
    if (atOnce) checkIfVisible();
    const timer = setInterval(checkIfVisible, CHECK_EVERY_MS);
    document.addEventListener("visibilitychange", checkIfVisible);
    window.addEventListener("online", checkIfVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", checkIfVisible);
      window.removeEventListener("online", checkIfVisible);
    };
  }, [check, atOnce]);

  return useMemo(() => ({ version, stale, refresh, readFailed }), [version, stale, refresh, readFailed]);
}
