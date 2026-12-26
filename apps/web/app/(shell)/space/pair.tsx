"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/button";
import { InviteActions } from "@/components/invite-actions";
import { TextField } from "@/components/text-field";
import { ApiError } from "@/lib/api";
import { t } from "@/lib/messages";
import { useSpace } from "@/lib/space-context";
import {
  firstName,
  formatCode,
  newInviteCode,
  otherName,
  renameSpace,
  type Invite,
  type Member,
  type Space,
} from "@/lib/spaces";
import { day } from "@/lib/when";

// The people in the space, the invite while the second place is free, and the name.
export function Pair() {
  const { space, setSpace, refresh } = useSpace();
  const other = otherName(space);
  const fallback = other ? t("space.name.both", { name: other }) : t("space.name.alone");
  const free = !space.closed && space.members.length < 2;

  return (
    <>
      <ul className="mt-2.5">
        {space.members.map((member) => (
          <PersonRow key={member.slot} member={member} />
        ))}
        {free && (
          <li className="flex items-center gap-3.5 px-5 py-3">
            <span aria-hidden className="size-11 shrink-0 rounded-full border border-dashed border-control-off" />
            <div>
              <b className="block font-medium">{t("space.nobody")}</b>
              <small className="text-caption text-muted">{t("space.nobody.hint")}</small>
            </div>
          </li>
        )}
      </ul>
      {free && <InviteBox spaceId={space.id} invite={space.invite} onChange={setSpace} onFull={refresh} />}
      <div className="mx-5 mt-2.5 border-t border-line">
        <SpaceName space={space} fallback={fallback} onChange={setSpace} />
      </div>
    </>
  );
}

function PersonRow({ member }: { member: Member }) {
  return (
    <li className="flex items-center gap-3.5 px-5 py-3">
      <span
        aria-hidden
        className={`grid size-11 shrink-0 place-items-center rounded-full border-2 bg-surface font-serif text-[18px] font-medium ${member.slot === 1 ? "border-person-first" : "border-person-second"}`}
      >
        {[...member.name.trim()][0]?.toUpperCase()}
      </span>
      <div className="min-w-0">
        <b className="block truncate font-medium">{member.you ? t("space.you") : firstName(member.name)}</b>
        <small className="text-caption text-muted">{since(member.joined_at)}</small>
      </div>
    </li>
  );
}

function since(joinedAt: string): string {
  const date = new Date(joinedAt);
  if (date.toDateString() === new Date().toDateString()) return t("space.since.today");
  return t("space.since", { date: day(date) });
}

type InviteBoxProps = {
  spaceId: string;
  /** Null once the code has expired. */
  invite: Invite | null;
  onChange: (space: Space) => void;
  /** The other person joined while this page was open. */
  onFull: () => void;
};

function InviteBox({ spaceId, invite, onChange, onFull }: InviteBoxProps) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<"replaced" | "failed" | null>(null);

  async function replace() {
    setBusy(true);
    setResult(null);
    try {
      onChange(await newInviteCode(spaceId));
      setResult("replaced");
    } catch (err) {
      if (err instanceof ApiError && err.code === "space_full") onFull();
      else setResult("failed");
    }
    setBusy(false);
  }

  return (
    <div className="mx-5 my-3.5 flex flex-col gap-2 rounded-input border border-line bg-surface p-[18px]">
      {invite && (
        <p className="font-serif text-[32px] leading-tight font-medium tracking-[0.08em]">{formatCode(invite.code)}</p>
      )}
      <p className="flex flex-wrap items-center gap-x-1.5 text-caption text-muted">
        {invite && <span>{t("space.invite.until", { date: day(new Date(invite.expires_at)) })}</span>}
        <button
          type="button"
          onClick={replace}
          disabled={busy}
          className="min-h-11 text-ink underline underline-offset-3 focus-visible:outline-2 focus-visible:outline-ink disabled:cursor-not-allowed"
        >
          {t("space.invite.new")}
        </button>
      </p>
      <p role="status" className="text-caption text-muted empty:sr-only">
        {result === "replaced" && t("space.invite.replaced")}
      </p>
      {result === "failed" && (
        <p role="alert" className="text-caption">
          {t("error.retry")}
        </p>
      )}
      {invite && <InviteActions key={invite.code} code={invite.code} className="grid-cols-[repeat(auto-fit,minmax(130px,1fr))]" />}
    </div>
  );
}

function SpaceName({ space, fallback, onChange }: { space: Space; fallback: string; onChange: (s: Space) => void }) {
  // Null while the name is only shown.
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // Closing the field removes what had the focus, so it goes back to Rename.
  const rename = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  const editing = draft !== null;
  useEffect(() => {
    if (wasEditing.current && !editing) rename.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (draft === null) return;
    setBusy(true);
    setFailed(false);
    try {
      onChange(await renameSpace(space.id, draft));
      setDraft(null);
    } catch {
      setFailed(true);
    }
    setBusy(false);
  }

  if (draft === null) {
    return (
      <div className="flex min-h-14 items-center justify-between gap-4 py-2.5">
        <div className="min-w-0">
          <small className="block text-caption text-muted">{t("space.name.label")}</small>
          <b className="block truncate font-medium">{space.name ?? fallback}</b>
        </div>
        {!space.closed && (
          <button
            ref={rename}
            type="button"
            onClick={() => {
              setFailed(false);
              setDraft(space.name ?? "");
            }}
            className="min-h-11 min-w-11 underline underline-offset-3 focus-visible:outline-2 focus-visible:outline-ink"
          >
            {t("space.rename")}
          </button>
        )}
      </div>
    );
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-2 py-3">
      <TextField
        label={t("space.name.label")}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder={fallback}
        maxLength={60}
        autoComplete="off"
        autoFocus
      />
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          {t("space.save")}
        </Button>
        <Button variant="secondary" onClick={() => setDraft(null)} disabled={busy}>
          {t("space.cancel")}
        </Button>
      </div>
      {failed && <p role="alert">{t("error.retry")}</p>}
    </form>
  );
}
