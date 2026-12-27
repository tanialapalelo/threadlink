// The space a person had open last on this device, which is where the app
// starts the next time.

import type { Person } from "./spaces";

const keyOf = (personId: string) => `threadlink.last-space.${personId}`;

export function rememberSpace(personId: string, spaceId: string): void {
  try {
    localStorage.setItem(keyOf(personId), spaceId);
  } catch {
    // Storage is off. The app starts with the first space.
  }
}

/** The ID of the space to show first, or null for a person without any. */
export function startSpace(me: Person): string | null {
  let last: string | null = null;
  try {
    last = localStorage.getItem(keyOf(me.id));
  } catch {
    // As above.
  }
  return (me.spaces.find((s) => s.id === last) ?? me.spaces[0])?.id ?? null;
}
