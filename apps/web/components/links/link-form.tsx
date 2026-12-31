"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/button";
import { Problem } from "@/components/problem";
import { TextField } from "@/components/text-field";
import { useAccount } from "@/lib/account-context";
import { ApiError, isSignedOut } from "@/lib/api";
import { getPreview, sendLink, sendLinkAgain, type Preview } from "@/lib/links";
import { useLive } from "@/lib/live";
import { t, type MessageKey } from "@/lib/messages";
import { keepUnsent, unsentKey } from "@/lib/unsent";
import { useTags } from "@/lib/use-links";
import { findAddress } from "@/lib/web-address";
import { splitTags, TagField } from "./tag-field";
import { linkTitle, Thumb } from "./thumb";

const TYPING_PAUSE_MS = 400;
export const NOTE_MAX = 1000;

const problems: Record<string, MessageKey> = {
  bad_url: "form.problem.url",
  bad_tag: "form.problem.tag",
  too_many_tags: "form.problem.tags",
  too_many_tries: "form.problem.wait",
};

/** What to say when the API refused a link. */
export function sendProblem(err: unknown): MessageKey {
  return (err instanceof ApiError && err.code && problems[err.code]) || "error.retry";
}

type Props = {
  spaceId: string;
  initialUrl?: string;
  /** The person has to choose a space first. */
  blocked?: boolean;
  onSent: () => void;
};

// The address, a note and tags. Used in the sheet and for shared links.
export function LinkForm({ spaceId, initialUrl = "", blocked = false, onSent }: Props) {
  const { me } = useAccount();
  const { refresh } = useLive();
  const { tags: used } = useTags(spaceId);
  const [url, setUrl] = useState(initialUrl);
  const [note, setNote] = useState("");
  const [tags, setTags] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<MessageKey | null>(null);
  // Kept for the same address and space while this form is open, so sending again after a
  // problem never adds the link twice.
  const tried = useRef<{ id: string; url: string; spaceId: string } | null>(null);
  const shown = useRef(false);
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);
  const noteId = useId();
  const address = findAddress(url);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!address) {
      setProblem("form.problem.url");
      return;
    }
    setBusy(true);
    setProblem(null);
    const again = tried.current?.url === address && tried.current.spaceId === spaceId;
    if (!tried.current || !again) tried.current = { id: crypto.randomUUID(), url: address, spaceId };
    const link = { id: tried.current.id, url: address, note: note.trim(), tags: splitTags(tags) };
    try {
      await (again ? sendLinkAgain : sendLink)(spaceId, link);
    } catch (err) {
      // Closed meanwhile: nobody sees the problem here, so the list shows it.
      const keep = !shown.current || (err instanceof ApiError && err.kind === "network");
      const kept = keep && keepUnsent(unsentKey(me.id, spaceId), link);
      if (!kept) {
        if (!isSignedOut(err)) setProblem(sendProblem(err));
        setBusy(false);
        return;
      }
    }
    refresh();
    if (shown.current) onSent();
  }

  return (
    <form onSubmit={send} className="flex flex-col gap-4">
      <div>
        <TextField
          label={t("form.url")}
          placeholder={t("form.url.placeholder")}
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setProblem(null);
          }}
          // Not type="url": that refuses "youtube.com/…" and text around a link.
          inputMode="url"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
        />
        {address && <PreviewBox address={address} />}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={noteId} className="font-medium">
          {t("form.note")} <span className="font-normal text-muted">{t("optional")}</span>
        </label>
        <textarea
          id={noteId}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t("form.note.placeholder")}
          maxLength={NOTE_MAX}
          rows={3}
          className="field field-sizing-content max-h-60 min-h-20 resize-none py-2.5"
        />
      </div>
      <TagField value={tags} onChange={setTags} used={(used ?? []).map((tag) => tag.name)} />
      <Button type="submit" disabled={busy || blocked || !url.trim()}>
        {t("form.send")}
      </Button>
      {problem && <Problem>{t(problem)}</Problem>}
    </form>
  );
}

function PreviewBox({ address }: { address: string }) {
  const [found, setFound] = useState<{ address: string; preview: Preview | null } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      getPreview(address).then(
        (preview) => {
          if (!cancelled) setFound({ address, preview });
        },
        () => {
          // The link can be sent without one.
          if (!cancelled) setFound({ address, preview: null });
        },
      );
    }, TYPING_PAUSE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [address]);

  const loading = found?.address !== address;
  const domain = new URL(address).hostname.replace(/^www\./, "");
  const preview = (!loading && found?.preview) || { url: address, title: "", thumbnail_url: "", domain, type: "link" as const };
  const title = linkTitle(preview);

  return (
    <div
      aria-busy={loading}
      className="mt-2 flex items-center gap-3 rounded-control border border-line p-2"
    >
      <Thumb link={preview} className="h-11 w-[72px] rounded-tag" />
      <div className="min-w-0 flex-1" role="status">
        <b className="line-clamp-2 font-medium break-words">{title}</b>
        <small className="block truncate text-caption text-muted">
          {loading ? t("form.preview.loading") : title === preview.domain ? t("form.preview.none") : preview.domain}
        </small>
      </div>
    </div>
  );
}
