// Tells the other open tabs that somebody signed in or out here, so none of
// them goes on as the person before.

const key = "threadlink.session-changed";

export function tellOtherTabs(): void {
  try {
    localStorage.setItem(key, String(Date.now()));
  } catch {
    // Storage is off. The tabs find out when their access token ends.
  }
}

/** Browsers send this event only to the other tabs. */
export function onOtherTabSession(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === key) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}
