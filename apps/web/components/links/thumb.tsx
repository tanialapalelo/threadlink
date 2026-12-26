"use client";

import { useState } from "react";
import type { Preview } from "@/lib/links";
import { t } from "@/lib/messages";

type Props = { link: Pick<Preview, "thumbnail_url" | "domain">; large?: boolean };

// The picture of a link, or a tile with the first letter of its site when
// there is none or it does not load.
export function Thumb({ link, large = false }: Props) {
  const [broken, setBroken] = useState<string | null>(null);
  const picture = link.thumbnail_url !== broken && link.thumbnail_url;
  const shape = large ? "w-full rounded-input" : "size-12 shrink-0 rounded-control";
  if (picture) {
    return (
      // Not next/image: pictures stay on the site they come from.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={picture}
        alt=""
        loading="lazy"
        decoding="async"
        // The site does not learn where the picture is shown.
        referrerPolicy="no-referrer"
        onError={() => setBroken(picture)}
        className={`bg-tile object-cover ${shape} ${large ? "aspect-video" : ""}`}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={`grid place-items-center bg-tile font-serif text-muted ${shape} ${large ? "h-[120px] text-[32px]" : "text-[20px]"}`}
    >
      {link.domain[0]?.toUpperCase()}
    </span>
  );
}

/** What to call a link: its title, or the kind of link and the site. */
export function linkTitle({ title, type, domain }: Pick<Preview, "title" | "type" | "domain">): string {
  if (title) return title;
  return type === "link" ? domain : t(`type.${type}.on`, { domain });
}
