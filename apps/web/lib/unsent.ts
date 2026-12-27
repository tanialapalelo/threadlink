// Links that could not be sent because there was no connection. They stay on
// this device only, per person and space, until they are sent or removed.

import { ApiError } from "./api";
import { sendLinkAgain, type NewLink } from "./links";

export type Unsent = NewLink & { at: string };

const prefix = "threadlink.unsent";
const listeners = new Set<() => void>();
const none: Unsent[] = [];
// The parsed value of each key, so React gets the same list until it changes.
const cache = new Map<string, { raw: string; list: Unsent[] }>();

export function unsentKey(personId: string, spaceId: string): string {
  return `${prefix}.${personId}.${spaceId}`;
}

export function readUnsent(key: string): Unsent[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(key);
  } catch {
    // Storage can be off. Then nothing is kept.
  }
  if (!raw) return none;
  const known = cache.get(key);
  if (known?.raw === raw) return known.list;
  let list: Unsent[] = none;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) list = parsed as Unsent[];
  } catch {
    // Not ours.
  }
  cache.set(key, { raw, list });
  return list;
}

function write(key: string, list: Unsent[]): boolean {
  try {
    if (list.length) localStorage.setItem(key, JSON.stringify(list));
    else localStorage.removeItem(key);
  } catch {
    return false;
  }
  listeners.forEach((listener) => listener());
  return true;
}

export function onUnsentChange(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener); // from another tab
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** Keeps a link for later. False when this device cannot. */
export function keepUnsent(key: string, link: NewLink): boolean {
  const rest = readUnsent(key).filter((l) => l.id !== link.id);
  return write(key, [{ ...link, at: new Date().toISOString() }, ...rest]);
}

export function removeUnsent(key: string, id: string): void {
  write(
    key,
    readUnsent(key).filter((l) => l.id !== id),
  );
}

// Also of spaces they are not in anymore.
function keysOf(personId: string): string[] {
  try {
    return Object.keys(localStorage).filter((key) => key.startsWith(`${prefix}.${personId}.`));
  } catch {
    return []; // Storage is off, so there is nothing.
  }
}

/** How many links of a person wait on this device, in all spaces. */
export function countUnsent(personId: string): number {
  return keysOf(personId).reduce((sum, key) => sum + readUnsent(key).length, 0);
}

export function clearUnsent(personId: string): void {
  for (const key of keysOf(personId)) write(key, []);
}

/**
 * Sends one of them, with the ID it already has, so it never arrives twice.
 * Throws when it stays unsent.
 */
export async function resend(key: string, spaceId: string, link: Unsent): Promise<void> {
  await sendLinkAgain(spaceId, { id: link.id, url: link.url, note: link.note, tags: link.tags });
  removeUnsent(key, link.id);
}

const sending = new Map<string, Promise<number>>();

/**
 * Sends all of them, oldest first, and stops when there is still no
 * connection. Returns how many went. Asked again meanwhile, it does not start twice.
 */
export function resendAll(key: string, spaceId: string): Promise<number> {
  const running = sending.get(key) ?? sendAll(key, spaceId).finally(() => sending.delete(key));
  sending.set(key, running);
  return running;
}

async function sendAll(key: string, spaceId: string): Promise<number> {
  let sent = 0;
  for (const link of [...readUnsent(key)].reverse()) {
    // Removed while the ones before it were sent.
    if (!readUnsent(key).some((l) => l.id === link.id)) continue;
    try {
      await resend(key, spaceId, link);
      sent++;
    } catch (err) {
      if (!(err instanceof ApiError) || err.kind !== "refused") break;
      // Refused: it stays, and Try again tells the person why.
    }
  }
  return sent;
}
