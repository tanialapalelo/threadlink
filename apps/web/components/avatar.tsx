"use client";

import { colourAmong, colourOf } from "@/lib/colour";
import { t } from "@/lib/messages";
import { useSpaceIfAny } from "@/lib/space-context";
import type { Author } from "@/lib/links";

const sizes = { small: "size-6 text-[11px]", large: "size-8 text-caption" };

/** The first letter of a name, for an avatar or a space without a picture. */
export function initial(name: string): string {
  return [...name.trim()][0]?.toUpperCase() ?? "";
}

type Props = { person: Author; size?: keyof typeof sizes; className?: string };

// A person as their initial. The name is always beside it, so it is hidden
// from screen readers.
export function Avatar({ person, size = "small", className = "" }: Props) {
  const members = useSpaceIfAny()?.space.members;
  const colour = members ? colourAmong(members, person.id) : colourOf(person.id);
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-full leading-none font-semibold text-bg select-none ${colour} ${sizes[size]} ${className}`}
    >
      {initial(person.name)}
    </span>
  );
}

/** Some people side by side, and how many more there are. */
export function Avatars({ people, max = 5 }: { people: Author[]; max?: number }) {
  const shown = people.slice(0, max);
  const more = people.length - shown.length;
  return (
    <span className="flex items-center">
      <span className="sr-only">{people.map((p) => p.name).join(", ")}</span>
      {shown.map((person) => (
        <Avatar key={person.id} person={person} className="-ml-[3px] ring-2 ring-bg first:ml-0" />
      ))}
      {more > 0 && (
        <span aria-hidden className="ml-1.5 text-caption text-muted">
          {t("people.more", { n: String(more) })}
        </span>
      )}
    </span>
  );
}

/** The coloured square of a space. */
export function SpaceMark({ space, className = "size-[22px] text-small" }: { space: Author; className?: string }) {
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-tag leading-none font-semibold text-bg ${colourOf(space.id)} ${className}`}
    >
      {initial(space.name)}
    </span>
  );
}
