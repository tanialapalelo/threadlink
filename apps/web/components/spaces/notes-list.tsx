"use client";

import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { linkTitle, Thumb } from "@/components/links/thumb";
import type { RecentNote } from "@/lib/links";
import { t } from "@/lib/messages";
import { useSpace } from "@/lib/space-context";
import { firstName } from "@/lib/spaces";
import { useMinute } from "@/lib/use-minute";
import { shortTime } from "@/lib/when";

export function NotesList({ notes }: { notes: RecentNote[] }) {
  const { space } = useSpace();
  useMinute();
  return (
    <ul>
      {notes.map((note) => (
        <li key={note.id} className="border-b border-line last:border-b-0">
          <Link
            href={`/spaces/${space.id}/links/${note.link.id}`}
            className="flex gap-3 py-3 transition-colors hover:bg-soft focus-visible:outline-offset-0 desk:-mx-2 desk:rounded-control desk:px-2"
          >
            <Avatar person={note.author} />
            <span className="min-w-0 flex-1">
              <span className="line-clamp-3 break-words">
                <b className="font-medium">{note.mine ? t("you") : firstName(note.author.name)}</b> {note.text}
              </span>
              <span className="mt-0.5 flex text-small leading-[18px] text-muted">
                <span className="truncate">{linkTitle(note.link)}</span>
                <span className="shrink-0">, {shortTime(note.created_at)}</span>
              </span>
            </span>
            <Thumb link={note.link} className="h-10 w-[52px] rounded-tag" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
