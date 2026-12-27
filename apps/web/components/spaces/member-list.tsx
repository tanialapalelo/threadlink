"use client";

import type { ReactNode } from "react";
import { Avatar } from "@/components/avatar";
import { t } from "@/lib/messages";
import { useSpace } from "@/lib/space-context";
import type { Member } from "@/lib/spaces";
import { day } from "@/lib/when";

function since(joinedAt: string): string {
  const date = new Date(joinedAt);
  if (date.toDateString() === new Date().toDateString()) return t("members.since.today");
  return t("members.since", { date: day(date) });
}

/** The people in the space, the owner first. `end` is at the end of a row. */
export function MemberList({ end }: { end?: (member: Member) => ReactNode }) {
  const { space } = useSpace();
  return (
    <ul>
      {space.members.map((member) => (
        <li key={member.id} className="flex min-h-15 items-center gap-3 border-b border-line py-2.5 last:border-b-0">
          <Avatar person={member} size="large" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{member.you ? t("members.you", { name: member.name }) : member.name}</p>
            <p className="text-caption text-muted">
              {member.owner ? t("members.owner", { since: since(member.joined_at) }) : since(member.joined_at)}
            </p>
          </div>
          {end?.(member)}
        </li>
      ))}
    </ul>
  );
}
