// A colour for every person and space, always the same one for the same ID.

import type { Member } from "./spaces";

const colours = [
  "bg-person-1",
  "bg-person-2",
  "bg-person-3",
  "bg-person-4",
  "bg-person-5",
  "bg-person-6",
  "bg-person-7",
  "bg-person-8",
];

function place(id: string): number {
  let sum = 0;
  for (const char of id) sum = (sum * 31 + char.charCodeAt(0)) >>> 0;
  return sum % colours.length;
}

export function colourOf(id: string): string {
  return colours[place(id)];
}

/**
 * The colour of a person among the members of a space. Whoever joined first
 * keeps theirs, and the next one with the same gets another, while there are any.
 */
export function colourAmong(members: Member[], id: string): string {
  const taken = new Set<number>();
  const inOrder = [...members].sort((a, b) => a.joined_at.localeCompare(b.joined_at) || a.id.localeCompare(b.id));
  for (const member of inOrder) {
    let at = place(member.id);
    while (taken.size < colours.length && taken.has(at)) at = (at + 1) % colours.length;
    if (member.id === id) return colours[at];
    taken.add(at);
  }
  return colourOf(id);
}
