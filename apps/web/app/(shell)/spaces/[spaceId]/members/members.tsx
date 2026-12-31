"use client";

import { Pencil, Tag } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button, ButtonLink } from "@/components/button";
import { Problem } from "@/components/problem";
import { ConfirmDialog } from "@/components/sheet";
import { Page, Panel } from "@/components/shell/page";
import { InvitePanel } from "@/components/spaces/invite";
import { MemberList } from "@/components/spaces/member-list";
import { TextField } from "@/components/text-field";
import { ApiError } from "@/lib/api";
import { focusTitle } from "@/lib/focus";
import { t } from "@/lib/messages";
import { useSpace } from "@/lib/space-context";
import { firstName, isOwner, removeMember, renameSpace, SPACE_NAME_MAX, type Member } from "@/lib/spaces";

// Who is in the space, how to get in, and everything about the space itself.
export function Members() {
  const { space } = useSpace();
  const owner = isOwner(space);
  const at = `/spaces/${space.id}`;
  return (
    <Page title={space.name} back={at}>
      <div className="grid max-w-[1120px] items-start gap-5 wide:grid-cols-[minmax(0,1fr)_400px] desk:gap-6">
        <Panel title={t("members.count", { n: String(space.members.length) })}>
          <div className="mt-2">
            <MemberList end={(member) => owner && !member.you && <Remove member={member} />} />
          </div>
        </Panel>
        <div className="flex flex-col gap-5 desk:gap-6">
          <Panel title={t("invite.panel")} hint={t("invite.body")}>
            <InvitePanel />
          </Panel>
          <Panel title={t("space.settings")}>
            <SpaceName />
            <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
              <ButtonLink variant="secondary" href={`${at}/tags`}>
                <Tag aria-hidden strokeWidth={1.6} size={18} />
                {t("tags.title")}
              </ButtonLink>
              <ButtonLink variant="secondary" href={`${at}/leave`}>
                {t("leave.open")}
              </ButtonLink>
            </div>
          </Panel>
        </div>
      </div>
    </Page>
  );
}

function Remove({ member }: { member: Member }) {
  const { space, setSpace, refresh } = useSpace();
  const [asking, setAsking] = useState(false);
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const name = firstName(member.name);

  async function remove() {
    setState("busy");
    try {
      const next = await removeMember(space.id, member.id);
      focusTitle();
      setSpace(next);
    } catch (err) {
      // Left already, or this person is not the owner anymore.
      if (err instanceof ApiError && err.kind === "refused") refresh();
      setState("failed");
    }
  }

  return (
    <>
      {state === "failed" && <Problem className="text-caption">{t("error.retry")}</Problem>}
      <Button
        variant="secondary"
        aria-label={t("members.remove.label", { name })}
        aria-haspopup="dialog"
        disabled={state === "busy"}
        onClick={() => setAsking(true)}
      >
        {t("members.remove")}
      </Button>
      {asking && (
        <ConfirmDialog
          title={t("members.remove.title", { name, space: space.name })}
          body={t("members.remove.body", { name })}
          confirm={t("members.remove.yes", { name })}
          cancel={t("cancel")}
          onConfirm={() => void remove()}
          onClose={() => setAsking(false)}
        />
      )}
    </>
  );
}

function SpaceName() {
  const { space, setSpace } = useSpace();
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
    if (!draft?.trim()) return;
    setBusy(true);
    setFailed(false);
    try {
      setSpace(await renameSpace(space.id, draft.trim()));
      setDraft(null);
    } catch {
      setFailed(true);
    }
    setBusy(false);
  }

  if (draft === null) {
    return (
      <div className="mt-3 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-caption text-muted">{t("spaces.name")}</p>
          <p className="font-medium break-words">{space.name}</p>
        </div>
        <button
          ref={rename}
          type="button"
          onClick={() => {
            setFailed(false);
            setDraft(space.name);
          }}
          className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-control border border-line px-3.5 font-medium transition-colors hover:bg-soft desk:min-h-9"
        >
          <Pencil aria-hidden strokeWidth={1.6} size={16} />
          {t("space.rename")}
        </button>
      </div>
    );
  }
  return (
    <form onSubmit={save} className="mt-3 flex flex-col gap-3">
      <TextField
        label={t("spaces.name")}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        maxLength={SPACE_NAME_MAX}
        autoComplete="off"
        autoFocus
      />
      <div className="flex gap-2">
        <Button type="submit" disabled={busy || !draft.trim()}>
          {t("save")}
        </Button>
        <Button variant="secondary" onClick={() => setDraft(null)} disabled={busy}>
          {t("cancel")}
        </Button>
      </div>
      {failed && <Problem>{t("error.retry")}</Problem>}
    </form>
  );
}
