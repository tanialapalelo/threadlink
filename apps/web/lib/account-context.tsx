"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LiveContext, useChecks } from "./live";
import { getMe, type Person } from "./spaces";
import { resendAll, unsentKey } from "./unsent";

export type AccountState = {
  me: Person;
  /** Reads the person and their spaces again, after a change. */
  refresh: () => void;
  /** Goes up when links that waited on this device were sent. */
  arrived: number;
};

const AccountContext = createContext<AccountState | null>(null);

export function useAccount(): AccountState {
  const state = useContext(AccountContext);
  if (!state) throw new Error("useAccount outside AccountProvider");
  return state;
}

// Keeps the list of spaces, with what is unread in each, up to date.
export function AccountProvider({ initial, children }: { initial: Person; children: ReactNode }) {
  const [me, setMe] = useState(initial);
  const shown = useRef(JSON.stringify(initial));

  const look = useCallback(async () => {
    const next = await getMe();
    const text = JSON.stringify(next);
    if (text === shown.current) return false;
    shown.current = text;
    setMe(next);
    return true;
  }, []);
  const live = useChecks(look, { atOnce: false });

  const { refresh } = live;
  const [arrived, setArrived] = useState(0);
  const onSent = useCallback(() => {
    setArrived((n) => n + 1);
    refresh();
  }, [refresh]);
  useSendWaiting(me, onSent);
  const value = useMemo(() => ({ me, refresh, arrived }), [me, refresh, arrived]);
  return (
    <AccountContext.Provider value={value}>
      <LiveContext.Provider value={live}>{children}</LiveContext.Provider>
    </AccountContext.Provider>
  );
}

// Sends what waits on this device when the app opens and when the connection
// returns, in every space.
function useSendWaiting(me: Person, onSent: () => void) {
  const spaces = me.spaces.map((s) => s.id).join(" ");
  useEffect(() => {
    async function sendAll() {
      let sent = 0;
      for (const id of spaces.split(" ").filter(Boolean)) sent += await resendAll(unsentKey(me.id, id), id);
      if (sent) onSent();
    }
    const send = () => void sendAll();
    send();
    window.addEventListener("online", send);
    return () => window.removeEventListener("online", send);
  }, [me.id, spaces, onSent]);
}
