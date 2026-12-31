"use client";

import { MessageSquare } from "lucide-react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Avatar } from "@/components/avatar";
import type { Link as SharedLink } from "@/lib/links";
import { t } from "@/lib/messages";
import { firstName } from "@/lib/spaces";
import { useMinute } from "@/lib/use-minute";
import { shortTime } from "@/lib/when";
import { leftList } from "./back-to-list";
import { Marked } from "./marked";
import { linkTitle, Thumb } from "./thumb";

type Props = {
  link: SharedLink;
  /** The page of this link. */
  href: string;
  /** The words of a search, to mark. */
  words?: string[];
  /** A button on the link. */
  action?: ReactNode;
  /** The name of its space, where links of several are together. */
  space?: string;
  /** The picture beside the text, when there is room. */
  wide?: boolean;
};

// The whole item can be clicked, but only the title is the link: that is what
// a screen reader says. The one that is open has a border in the accent.
const item =
  "relative border-line transition-colors has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-accent";

function Title({ link, href, words = [] }: Pick<Props, "link" | "href" | "words">) {
  const pathname = usePathname();
  // From one open link to the next is one step, so Close still leads to the list.
  const beside = Boolean(useParams().linkId);
  return (
    <>
      {link.unseen && (
        <span role="img" aria-label={t("list.unread")} className="mr-1.5 inline-block size-2 rounded-full bg-accent" />
      )}
      <Link
        href={href}
        scroll={false}
        replace={beside}
        onClick={beside ? undefined : () => leftList(href)}
        aria-current={pathname.endsWith(`/${link.id}`) ? "page" : undefined}
        className="outline-none after:absolute after:inset-0"
      >
        <Marked text={linkTitle(link)} words={words} />
      </Link>
    </>
  );
}

function Source({ link, words = [], space }: Pick<Props, "link" | "words" | "space">) {
  const domain = linkTitle(link) === link.domain ? t("type.link") : <Marked text={link.domain} words={words} />;
  return (
    <>
      {domain}
      {space && ` · ${space}`}
    </>
  );
}

const nameOf = (link: SharedLink) => (link.mine ? t("you") : firstName(link.sender.name));

function Time({ link }: { link: SharedLink }) {
  return (
    <time dateTime={link.created_at} suppressHydrationWarning>
      {shortTime(link.created_at)}
    </time>
  );
}

export function LinkCard({ link, href, words = [], action, space, wide = false }: Props) {
  useMinute();
  const note = link.notes.at(0);
  // The first note is the sender's, unless they wrote none or a search found
  // another one.
  const own = note?.author.id === link.sender.id;
  const replies = link.note_count - (note ? 1 : 0);
  return (
    <li
      className={`${item} flex flex-col overflow-hidden rounded-card border bg-bg hover:border-field has-[a[aria-current]]:border-accent has-[a[aria-current]]:shadow-[0_0_0_1px_var(--color-accent)] ${
        wide ? "@min-[640px]:grid @min-[640px]:grid-cols-[1.25fr_1fr] @min-[640px]:grid-rows-[1fr_auto]" : ""
      }`}
    >
      <Thumb
        link={link}
        className={`aspect-video w-full ${wide ? "@min-[640px]:row-span-2 @min-[640px]:h-full" : ""}`}
      />
      <div className={`flex-1 px-4 pt-3.5 pb-3.5 ${wide ? "@min-[640px]:p-6" : ""}`}>
        <h2
          className={`line-clamp-2 font-medium break-words ${wide ? "text-card @min-[640px]:line-clamp-3 @min-[640px]:text-[20px] @min-[640px]:leading-[27px]" : "text-card"}`}
        >
          <Title link={link} href={href} words={words} />
        </h2>
        <p className="mt-0.5 truncate text-caption text-muted">
          <Source link={link} words={words} space={space} />
        </p>
        {note && (
          <div className="mt-3 flex gap-2.5">
            <Avatar person={note.author} />
            <p className={`pt-0.5 break-words whitespace-pre-line ${wide ? "line-clamp-4" : "line-clamp-3"} min-w-0`}>
              <span className="sr-only">{note.mine ? t("you") : note.author.name}: </span>
              <Marked text={note.text} words={words} />
            </p>
          </div>
        )}
      </div>
      <div
        className={`flex min-h-6 items-center gap-2 px-4 pb-3.5 text-caption text-muted ${wide ? "@min-[640px]:px-6 @min-[640px]:pb-5" : ""}`}
      >
        {!own && <Avatar person={link.sender} />}
        <span className="min-w-0 truncate">
          {nameOf(link)}, <Time link={link} />
        </span>
        <span className="ml-auto flex items-center gap-2">
          {replies > 0 && (
            <span className="flex items-center gap-1">
              <MessageSquare aria-hidden strokeWidth={1.6} size={15} />
              <span aria-hidden>{replies}</span>
              <span className="sr-only">{replies === 1 ? t("list.notes.one") : t("list.notes", { n: String(replies) })}</span>
            </span>
          )}
          {action && <span className="relative z-[1] -my-2 -mr-2">{action}</span>}
        </span>
      </div>
    </li>
  );
}

// A phone shows cards instead: a row has no room there.
export function LinkRow(props: Props) {
  const { link, href, words = [], action, space } = props;
  useMinute();
  const note = link.notes.at(0);
  const tag = link.tags.at(0);
  return (
    <li
      className={`${item} grid grid-cols-[72px_minmax(0,1fr)_96px_auto] items-center gap-4 border-b px-3 py-2.5 hover:bg-soft has-[a[aria-current]]:bg-accent-soft @min-[820px]:grid-cols-[72px_minmax(0,1.5fr)_minmax(0,1.3fr)_110px_90px_84px_auto]`}
    >
      <Thumb link={link} className="h-11 w-[72px] rounded-tag" />
      <div className="min-w-0">
        <h2 className="truncate font-medium">
          <Title link={link} href={href} words={words} />
        </h2>
        <p className="truncate text-caption text-muted">
          <Source link={link} words={words} space={space} />
        </p>
      </div>
      <p className="hidden truncate text-muted @min-[820px]:block">{note && <Marked text={note.text} words={words} />}</p>
      <p className="hidden min-w-0 items-center gap-2 @min-[820px]:flex">
        <Avatar person={link.sender} />
        <span className="truncate">{nameOf(link)}</span>
      </p>
      <p className="hidden min-w-0 @min-[820px]:block">
        {tag && <span className="inline-block max-w-full truncate rounded-tag bg-soft px-2 py-px">{tag.name}</span>}
      </p>
      <p className="truncate text-caption text-muted">
        <Time link={link} />
      </p>
      <span className="relative z-[1]">{action}</span>
    </li>
  );
}
