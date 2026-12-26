import type { Space } from "@/lib/spaces";

/** The rule beside what a person wrote, in their colour. */
export function ruleColour(space: Space, mine: boolean): string {
  const own = space.members.find((m) => m.you)?.slot ?? 1;
  return (mine ? own : 3 - own) === 1 ? "border-person-first" : "border-person-second";
}
