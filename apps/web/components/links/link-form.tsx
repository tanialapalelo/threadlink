"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/button";
import { TextField } from "@/components/text-field";
import { ApiError, isSignedOut } from "@/lib/api";
import { addTag, getPreview, putNote, sendLink, type Link, type NewLink, type Preview } from "@/lib/links";
import { t, type MessageKey } from "@/lib/messages";
import { useSpace } from "@/lib/space-context";
import { otherName } from "@/lib/spaces";
import { keepUnsent, unsentKey } from "@/lib/unsent";
import { useTags } from "@/lib/use-links";
import { findAddress } from "@/lib/web-address";
import { ruleColour } from "./person";
import { splitTags, TagField } from "./tag-field";
import { linkTitle, Thumb } from "./thumb";

const TYPING_PAUSE_MS = 400;
export const NOTE_MAX = 1000;

const problems: Record<string, MessageKey> = {
  bad_url: "form.problem.url",
  bad_tag: "form.problem.tag",
  too_many_tags: "form.problem.tags",
  space_closed: "form.problem.closed",
  too_many_tries: "form.problem.wait",
};

/** What to say when the API refused a link. */
export function sendProblem(err: unknown): MessageKey {
  return (err instanceof ApiError && err.code && problems[err.code]) || "error.retry";
}

// An earlier try may have arrived after all, with the note and tags of then.
async function catchUp(spaceId: string, sent: Link, wanted: NewLink) {
  if ((sent.notes.find((n) => n.mine)?.text ?? "") !== wanted.note) await putNote(spaceId, sent.id, wanted.note);
  const has = new Set(sent.tags.map((tag) => tag.name.toLowerCase()));
  for (const name of wanted.tags) if (!has.has(name.toLowerCase())) await addTag(spaceId, sent.id, name);
}

type Props = { initialUrl?: string; onSent: () => void };

// The address, a note and tags. Used in the sheet and for shared links.
export function LinkForm({ initialUrl = "", onSent }: Props) {
  const { me, space, refresh } = useSpace();
  const { tags: used } = useTags();
  const [url, setUrl] = useState(initialUrl);
  const [note, setNote] = useState("");
  const [tags, setTags] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<MessageKey | null>(null);
  // Kept for the same address while this form is open, so sending again after a
  // problem never adds the link twice.
  const tried = useRef<{ id: string; url: string } | null>(null);
  const shown = useRef(false);
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);
  const noteId = useId();
  const name = otherName(space);
  const address = findAddress(url);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!address) {
      setProblem("form.problem.url");
      return;
    }
    setBusy(true);
    setProblem(null);
    const again = tried.current?.url === address;
    if (!tried.current || !again) tried.current = { id: crypto.randomUUID(), url: address };
    const link = { id: tried.current.id, url: address, note: note.trim(), tags: splitTags(tags) };
    let arrived = false;
    try {
      const sent = await sendLink(space.id, link);
      arrived = true;
      if (again) await catchUp(space.id, sent, link);
    } catch (err) {
      // Closed meanwhile: nobody sees the problem here, so the feed shows it.
      const keep = !shown.current || (err instanceof ApiError && err.kind === "network");
      const kept = keep && !arrived && keepUnsent(unsentKey(me.id, space.id), link);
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
    <form onSubmit={send} className="flex flex-col gap-3.5">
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
          className="w-full"
        />
        {address && <PreviewBox address={address} />}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={noteId} className="text-caption text-muted">
          {name ? t("form.note", { name }) : t("form.note.alone")}
        </label>
        <textarea
          id={noteId}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={NOTE_MAX}
          rows={3}
          className={`field-sizing-content max-h-60 min-h-20 resize-none rounded-input border border-l-2 border-line bg-surface px-3.5 py-2.5 font-serif text-note focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${ruleColour(space, true).replace("border-", "border-l-")}`}
        />
      </div>
      <TagField value={tags} onChange={setTags} used={(used ?? []).map((tag) => tag.name)} />
      <div>
        <Button type="submit" disabled={busy || !url.trim()} className="h-[50px] w-full">
          {t("form.send")}
        </Button>
        {problem && (
          <p role="alert" className="mt-2">
            {t(problem)}
          </p>
        )}
      </div>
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
      className="mt-2.5 flex items-center gap-[11px] rounded-input border border-line bg-surface p-2.5"
    >
      <Thumb link={preview} />
      <div className="min-w-0 flex-1" role="status">
        <b className="line-clamp-2 leading-[20px] font-medium break-words">{title}</b>
        <small className="block truncate text-caption text-muted">
          {loading ? t("form.preview.loading") : title === preview.domain ? t("form.preview.none") : preview.domain}
        </small>
      </div>
    </div>
  );
}
