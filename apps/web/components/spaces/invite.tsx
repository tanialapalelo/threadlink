"use client";

import { useRef, useState, type ReactNode } from "react";
import { Button, TextButton } from "@/components/button";
import { InviteActions } from "@/components/invite-actions";
import { Problem } from "@/components/problem";
import { Sheet } from "@/components/sheet";
import { t, type MessageKey } from "@/lib/messages";
import { useSpace } from "@/lib/space-context";
import { ApiError } from "@/lib/api";
import { endInvite, formatCode, isOwner, joinLink, MEMBERS_MAX, newInvite, type Space } from "@/lib/spaces";
import { day } from "@/lib/when";

/** The link and code that let people in, and for the owner the way to change them. */
export function InvitePanel() {
  const { space, setSpace, refresh } = useSpace();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<MessageKey | null>(null);
  const [failed, setFailed] = useState(false);
  const owner = isOwner(space);
  const { invite } = space;

  async function change(how: (id: string) => Promise<Space>, done: MessageKey) {
    setBusy(true);
    setSaid(null);
    setFailed(false);
    try {
      setSpace(await how(space.id));
      setSaid(done);
    } catch (err) {
      // Somebody took the last place, or this person is not the owner anymore.
      if (err instanceof ApiError && err.kind === "refused") refresh();
      setFailed(true);
    }
    setBusy(false);
  }

  if (space.members.length >= MEMBERS_MAX) return <p className="mt-2 text-muted">{t("invite.full")}</p>;
  return (
    <div className="mt-3 flex flex-col gap-3">
      {invite ? (
        <>
          <div className="rounded-control bg-soft px-3.5 py-3">
            <p className="break-all select-all">{joinLink(invite.code)}</p>
            <p className="mt-1.5 text-caption text-muted">
              {t("invite.code")} <span className="font-medium text-ink select-all">{formatCode(invite.code)}</span>
            </p>
          </div>
          <InviteActions key={invite.code} code={invite.code} />
          <p className="text-caption text-muted">{t("invite.until", { date: day(new Date(invite.expires_at)) })}</p>
        </>
      ) : (
        <p className="text-muted">{t(owner ? "invite.off" : "invite.off.member")}</p>
      )}
      {owner && (
        <div className="flex flex-wrap items-center gap-x-4">
          {invite ? (
            <>
              <TextButton disabled={busy} onClick={() => change(newInvite, "invite.replaced")}>
                {t("invite.new")}
              </TextButton>
              <TextButton disabled={busy} onClick={() => change(endInvite, "invite.ended")}>
                {t("invite.end")}
              </TextButton>
            </>
          ) : (
            <Button disabled={busy} onClick={() => change(newInvite, "invite.made")}>
              {t("invite.make")}
            </Button>
          )}
        </div>
      )}
      <p role="status" className="text-caption text-muted empty:sr-only">
        {said && t(said)}
      </p>
      {failed && <Problem>{t("error.retry")}</Problem>}
    </div>
  );
}

/** A button that opens the invite of the space. */
export function Invite({ children }: { children: ReactNode }) {
  const { space } = useSpace();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {children}
      </Button>
      {open && (
        <Sheet title={t("invite.title", { space: space.name })} onClose={() => setOpen(false)}>
          <p className="text-muted">{t("invite.body")}</p>
          <InvitePanel />
        </Sheet>
      )}
    </>
  );
}

/** Above the links while this person is the only one in the space. */
export function InviteStrip() {
  const { space, setSpace } = useSpace();
  const section = useRef<HTMLElement>(null);
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");

  async function make() {
    setState("busy");
    try {
      const next = await newInvite(space.id);
      section.current?.focus({ preventScroll: true });
      setSpace(next);
      setState("idle");
    } catch {
      setState("failed");
    }
  }

  return (
    <section
      ref={section}
      tabIndex={-1}
      className="mb-5 outline-none flex max-w-[1080px] flex-col gap-4 rounded-card bg-accent-soft px-5 py-4 @min-[600px]:flex-row @min-[600px]:items-center"
    >
      <div className="min-w-0 flex-1">
        <h2 className="text-card font-medium break-words">{t("invite.title", { space: space.name })}</h2>
        <p className="text-muted">{t("invite.body")}</p>
      </div>
      {space.invite ? (
        <InviteActions code={space.invite.code} />
      ) : (
        <div className="flex flex-col gap-2">
          <Button disabled={state === "busy"} onClick={make}>
            {t("invite.make")}
          </Button>
          {state === "failed" && <Problem>{t("error.retry")}</Problem>}
        </div>
      )}
    </section>
  );
}
