"use client";

import { useSyncExternalStore } from "react";

// Whether links are shown as cards or as rows. Remembered on this device.
export type ListView = "cards" | "rows";

const key = "threadlink.list-view";
const listeners = new Set<() => void>();
// For a browser that keeps nothing.
let chosen: ListView = "cards";

function read(): ListView {
  try {
    return localStorage.getItem(key) === "rows" ? "rows" : "cards";
  } catch {
    return chosen;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useListView(): [ListView, (view: ListView) => void] {
  const view = useSyncExternalStore(subscribe, read, () => "cards" as const);
  return [
    view,
    (next) => {
      chosen = next;
      try {
        localStorage.setItem(key, next);
      } catch {
        // Kept until the page is closed.
      }
      listeners.forEach((listener) => listener());
    },
  ];
}
