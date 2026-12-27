"use client";

import { useState } from "react";
import { colourOf } from "@/lib/colour";
import type { Preview } from "@/lib/links";
import { t } from "@/lib/messages";

type Props = { link: Pick<Preview, "thumbnail_url" | "domain">; className: string };

// These sites draw their pictures with text up to the edge.
const whole = /^https:\/\/opengraph\.githubassets\.com\//;

// The picture of a link, or the first letter of its site when there is none or
// it does not load. `className` gives the size.
export function Thumb({ link, className }: Props) {
  const [broken, setBroken] = useState<string | null>(null);
  const picture = link.thumbnail_url !== broken && link.thumbnail_url;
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
        className={`shrink-0 ${whole.test(picture) ? "bg-bg object-contain" : "bg-soft object-cover"} ${className}`}
      />
    );
  }
  return (
    <span aria-hidden className={`@container grid shrink-0 place-items-center overflow-hidden bg-soft ${className}`}>
      <span
        className={`grid size-7 place-items-center rounded-tag text-body font-semibold text-bg @min-[200px]:size-12 @min-[200px]:rounded-card @min-[200px]:text-[20px] ${colourOf(link.domain)}`}
      >
        {link.domain[0]?.toUpperCase()}
      </span>
    </span>
  );
}

/** What to call a link: its title, or the kind of link and the site. */
export function linkTitle({ title, type, domain }: Pick<Preview, "title" | "type" | "domain">): string {
  if (title) return title;
  return type === "link" ? domain : t(`type.${type}.on`, { domain });
}
