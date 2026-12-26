"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/button";
import { InviteActions } from "@/components/invite-actions";
import { LoadingFeed } from "@/components/loading";
import { ServerProblem } from "@/components/server-problem";
import { TextField } from "@/components/text-field";
import { ApiError, isSignedOut } from "@/lib/api";
import { t } from "@/lib/messages";
import {
  firstName,
  formatCode,
  getMe,
  getSpace,
  newInviteCode,
  renameSpace,
  type Invite,
  type Member,
  type Space,
} from "@/lib/spaces";

async function ownSpace(): Promise<Space> {
  const { space_id } = await getMe();
  // SpaceGate only lets through a person with a space.
  if (!space_id) throw new Error("no space");
  return getSpace(space_id);
}

// The people in the space, the invite while the second place is free, and the name.
export function Pair() {
  const [state, setState] = useState<Space | "loading" | "problem">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    ownSpace().then(
      (space) => {
        if (!cancelled) setState(space);
      },
      (err: unknown) => {
        if (!cancelled && !isSignedOut(err)) setState("problem");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  function reload() {
    setState("loading");
    setAttempt((n) => n + 1);
  }

  if (state === "loading") return <LoadingFeed />;
  if (state === "problem") return <ServerProblem onRetry={reload} />;

  const other = state.members.find((m) => !m.you);
  const fallback = other ? t("space.name.both", { name: firstName(other.name) }) : t("space.name.alone");
  const free = !state.closed && state.members.length < 2;

  return (
    <>
      <ul className="mt-2.5">
        {state.members.map((member, i) => (
          <PersonRow key={i} member={member} first={i === 0} />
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
      {free && <InviteBox spaceId={state.id} invite={state.invite} onChange={setState} onFull={reload} />}
      <div className="mx-5 mt-2.5 border-t border-line">
        <SpaceName space={state} fallback={fallback} onChange={setState} />
      </div>
    </>
  );
}

function PersonRow({ member, first }: { member: Member; first: boolean }) {
  return (
    <li className="flex items-center gap-3.5 px-5 py-3">
      <span
        aria-hidden
        className={`grid size-11 shrink-0 place-items-center rounded-full border-2 bg-surface font-serif text-[18px] font-medium ${first ? "border-person-first" : "border-person-second"}`}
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

// "3 November", with the year once it is not this one.
function day(date: Date): string {
  const year = date.getFullYear() === new Date().getFullYear() ? undefined : "numeric";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year });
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
