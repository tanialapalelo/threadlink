"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import type { Link as SharedLink } from "@/lib/links";
import { t } from "@/lib/messages";
import { useSpace } from "@/lib/space-context";
import { otherName } from "@/lib/spaces";
import { useMinute } from "@/lib/use-minute";
import { shortTime } from "@/lib/when";
import { leftList } from "./list-detail";
import { Marked } from "./marked";
import { ruleColour } from "./person";
import { linkTitle, Thumb } from "./thumb";

type Props = {
  link: SharedLink;
  /** The page of this link. */
  href: string;
  /** The words of a search, to mark. */
  words?: string[];
  /** A button at the end of the row. */
  action?: ReactNode;
};

export function LinkRow({ link, href, words = [], action }: Props) {
  const { space } = useSpace();
  useMinute();
  const pathname = usePathname();
  const current = pathname.endsWith(`/${link.id}`);
  // The sender's own words. In a search it can be the other note that matched.
  const own = link.notes.find((n) => n.mine === link.mine);
  const lower = words.map((w) => w.toLowerCase());
  const note = link.notes.find((n) => lower.some((w) => n.text.toLowerCase().includes(w))) ?? own;
  const title = linkTitle(link);

  return (
    <li className="relative border-b border-line has-[a[aria-current]]:bg-ink/6">
      <Link
        href={href}
        scroll={false}
        onClick={leftList}
        aria-current={current ? "page" : undefined}
        className={`block py-3.5 pl-[26px] outline-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink ${action ? "pr-14" : "pr-5"}`}
      >
        {link.unseen && (
          <span
            role="img"
            aria-label={t("row.unseen")}
            className="absolute top-[19px] left-2.5 size-2 rounded-full bg-person-first"
          />
        )}
        <span className={`flex justify-between gap-3 text-caption text-muted ${action ? "-mr-9" : ""}`}>
          <span className="truncate">{link.mine ? t("space.you") : (otherName(space) ?? t("person.other"))}</span>
          <time dateTime={link.created_at} className="shrink-0" suppressHydrationWarning>
            {shortTime(link.created_at)}
          </time>
        </span>
        {note && (
          <span
            className={`mt-1.5 mb-2.5 line-clamp-2 border-l-2 pl-[11px] font-serif text-[17px] leading-[23px] break-words ${ruleColour(space, note.mine)}`}
          >
            <Marked text={note.text} words={words} />
          </span>
        )}
        <span className={`flex items-center gap-[11px] ${note ? "" : "mt-2"}`}>
          <Thumb link={link} />
          <span className="min-w-0 flex-1">
            <b className="line-clamp-2 leading-[20px] font-medium break-words">
              <Marked text={title} words={words} />
            </b>
            <small className="block truncate text-caption text-muted">
              {title === link.domain ? t("type.link") : <Marked text={link.domain} words={words} />}
            </small>
          </span>
        </span>
      </Link>
      {action && <span className="absolute right-2 bottom-4">{action}</span>}
    </li>
  );
}
