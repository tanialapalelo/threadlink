"use client";

import { Bookmark, ExternalLink, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Avatar, Avatars } from "@/components/avatar";
import { Button, ButtonAnchor, ButtonLink, TextButton } from "@/components/button";
import { Empty } from "@/components/empty";
import { IconButton } from "@/components/icon-button";
import { Loading } from "@/components/loading";
import { askAboutNotifications } from "@/components/notifications/ask";
import { Problem } from "@/components/problem";
import { ServerProblem } from "@/components/server-problem";
import { ConfirmDialog } from "@/components/sheet";
import { ApiError, isSignedOut } from "@/lib/api";
import {
  addNote,
  addTag,
  deleteLink,
  deleteNote,
  editNote,
  getLink,
  markSeen,
  removeTag,
  setSaved,
  type Link as SharedLink,
  type Note,
} from "@/lib/links";
import { focusTitle } from "@/lib/focus";
import { useLive } from "@/lib/live";
import { t, type MessageKey } from "@/lib/messages";
import { useSpace } from "@/lib/space-context";
import { firstName, isOwner } from "@/lib/spaces";
import { useTags } from "@/lib/use-links";
import { useMinute } from "@/lib/use-minute";
import { appName, isWebAddress } from "@/lib/web-address";
import { longTime, shortTime } from "@/lib/when";
import { BackToList } from "./back-to-list";
import { readFilters, writeFilters } from "./filters";
import { NOTE_MAX, sendProblem } from "./link-form";
import { tagButton } from "./tag-field";
import { linkTitle, Thumb } from "./thumb";

// The key starts afresh for every link: nothing half typed moves along.
export function LinkDetail() {
  const id = String(useParams().linkId);
  return <Detail key={id} id={id} />;
}

function Detail({ id }: { id: string }) {
  const { space, refresh } = useSpace();
  const { version, readFailed } = useLive();
  const router = useRouter();
  const list = `/spaces/${space.id}${writeFilters(readFilters(useSearchParams()))}`;
  const [link, setLink] = useState<SharedLink | "loading" | "problem" | "missing">("loading");
  const [attempt, setAttempt] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const seen = useRef(false);

  useEffect(() => {
    let cancelled = false;
    getLink(space.id, id).then(
      (next) => {
        if (!cancelled) setLink(next);
      },
      (err: unknown) => {
        if (cancelled || isSignedOut(err)) return;
        if (err instanceof ApiError && err.status === 404) setLink("missing");
        // What is on screen stays when only the refresh failed.
        else {
          setLink((now) => (typeof now === "object" ? now : "problem"));
          readFailed();
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [space.id, id, version, attempt, readFailed]);

  const loaded = typeof link === "object";
  const unseen = loaded && link.unseen;
  useEffect(() => {
    if (!loaded) return;
    // Without a column of its own this lies over the list, so the focus comes along.
    if (window.matchMedia?.("(max-width: 1399px)").matches) heading.current?.focus({ preventScroll: true });
  }, [loaded]);
  useEffect(() => {
    if (!unseen || seen.current) return;
    seen.current = true;
    markSeen(space.id, id).then(
      () => {
        refresh();
        askAboutNotifications();
      },
      () => {
        // It stays unread, and is marked the next time it is opened.
        seen.current = false;
      },
    );
  }, [unseen, space.id, id, refresh]);

  if (typeof link === "string") {
    return (
      <>
        <div className="flex min-h-14 items-center justify-end px-3 desk:min-h-16">
          <BackToList href={list} />
        </div>
        {link === "loading" && <Loading />}
        {link === "problem" && (
          <ServerProblem
            onRetry={() => {
              setLink("loading");
              setAttempt((n) => n + 1);
            }}
          />
        )}
        {link === "missing" && (
          <Empty title={t("missing.title")}>
            <div className="mt-5">
              <ButtonLink href={`/spaces/${space.id}`}>{t("missing.go")}</ButtonLink>
            </div>
          </Empty>
        )}
      </>
    );
  }

  return (
    <article className="flex min-h-full flex-col">
      <div className="flex min-h-14 shrink-0 items-center gap-1 pr-3 pl-5 desk:min-h-16">
        <SharedBy link={link} />
        {(link.mine || isOwner(space)) && (
          <DeleteLink
            onDelete={async () => {
              await deleteLink(space.id, id);
              refresh();
              focusTitle();
              router.replace(list, { scroll: false });
            }}
          />
        )}
        <BackToList href={list} />
      </div>
      <div className="flex-1 px-5 pb-6">
        <Thumb link={link} className="aspect-video w-full rounded-card" />
        <h2 ref={heading} tabIndex={-1} className="mt-4 text-title font-semibold break-words outline-none">
          {linkTitle(link)}
        </h2>
        <p className="mt-0.5 text-caption break-words text-muted">
          {link.title || link.preview_pending ? link.domain : t("form.preview.none")}
        </p>
        <Actions link={link} onChange={setLink} />
        <Tags link={link} onChange={setLink} />
        {link.seen_by && link.seen_by.length > 0 && (
          <p className="mt-4 flex items-center gap-2.5 text-caption text-muted">
            {t("detail.seen-by")}
            <Avatars people={link.seen_by} />
          </p>
        )}
        <Notes link={link} onChange={setLink} />
      </div>
      <Reply link={link} onChange={setLink} />
    </article>
  );
}

function SharedBy({ link }: { link: SharedLink }) {
  useMinute();
  return (
    <p className="mr-auto flex min-w-0 items-center gap-2.5 text-caption text-muted">
      <Avatar person={link.sender} />
      <span className="truncate">
        <span className="font-medium text-ink">{link.mine ? t("you") : link.sender.name}</span>,{" "}
        {longTime(link.created_at)}
      </span>
    </p>
  );
}

function DeleteLink({ onDelete }: { onDelete: () => Promise<void> }) {
  const [asking, setAsking] = useState(false);
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  return (
    <>
      {state === "failed" && <Problem className="text-caption">{t("error.retry")}</Problem>}
      <IconButton
        label={t("detail.delete")}
        aria-haspopup="dialog"
        disabled={state === "busy"}
        onClick={() => setAsking(true)}
      >
        <Trash2 aria-hidden strokeWidth={1.6} size={18} />
      </IconButton>
      {asking && (
        <ConfirmDialog
          title={t("detail.delete.title")}
          body={t("detail.delete.body")}
          confirm={t("detail.delete.yes")}
          cancel={t("keep")}
          onConfirm={() => {
            setState("busy");
            onDelete().catch(() => setState("failed"));
          }}
          onClose={() => setAsking(false)}
        />
      )}
    </>
  );
}

type PartProps = { link: SharedLink; onChange: (link: SharedLink) => void };

function Actions({ link, onChange }: PartProps) {
  const { space, refresh } = useSpace();
  const [failed, setFailed] = useState(false);
  // What was tapped, until the API has it. One change at a time.
  const [wanted, setWanted] = useState<boolean | null>(null);
  const saved = wanted ?? link.saved;
  const app = appName(link.domain);

  async function toggle() {
    if (wanted !== null) return;
    setFailed(false);
    setWanted(!saved);
    try {
      onChange(await setSaved(space.id, link.id, !saved));
      refresh();
    } catch {
      setFailed(true);
    }
    setWanted(null);
  }

  return (
    <>
      <div className="mt-4 flex gap-2">
        {isWebAddress(link.url) && (
          <ButtonAnchor href={link.url} className="flex-1">
            <ExternalLink aria-hidden strokeWidth={1.6} size={16} />
            {app ? t("detail.open.app", { app }) : t("detail.open")}
          </ButtonAnchor>
        )}
        <Button variant="secondary" aria-pressed={saved} onClick={toggle}>
          <Bookmark aria-hidden strokeWidth={1.6} size={16} className={saved ? "fill-current text-accent" : ""} />
          {t(saved ? "detail.saved" : "detail.save")}
        </Button>
      </div>
      {failed && <Problem className="mt-2">{t("error.retry")}</Problem>}
    </>
  );
}

function Tags({ link, onChange }: PartProps) {
  const { space, refresh } = useSpace();
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <TagEditor
        link={link}
        onChange={(next) => {
          onChange(next);
          refresh();
        }}
        onDone={() => setEditing(false)}
      />
    );
  }
  return (
    <div className="mt-4 flex flex-wrap items-center gap-1.5">
      {link.tags.map((tag) => (
        <Link key={tag.id} href={`/spaces/${space.id}?tag=${tag.id}`} className={`flex items-center ${tagButton}`}>
          <span className="truncate">{tag.name}</span>
        </Link>
      ))}
      <TextButton onClick={() => setEditing(true)} className="px-1.5">
        {t(link.tags.length ? "detail.tags.edit" : "detail.tags.add")}
      </TextButton>
    </div>
  );
}

const SUGGESTIONS = 5;

function TagEditor({ link, onChange, onDone }: PartProps & { onDone: () => void }) {
  const { space } = useSpace();
  const { tags } = useTags(space.id);
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const taken = new Set(link.tags.map((tag) => tag.id));
  const typed = name.trim().toLowerCase();
  const suggestions = (tags ?? [])
    .filter((tag) => !taken.has(tag.id) && tag.name.toLowerCase().includes(typed))
    .slice(0, SUGGESTIONS);

  async function apply(change: () => Promise<SharedLink>) {
    setBusy(true);
    setProblem(null);
    try {
      onChange(await change());
      setName("");
      input.current?.focus();
    } catch (err) {
      if (!isSignedOut(err)) setProblem(sendProblem(err));
    }
    setBusy(false);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (typed) void apply(() => addTag(space.id, link.id, name));
    else onDone();
  }

  return (
    <div className="mt-4 rounded-control bg-soft p-3">
      {link.tags.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5">
          {link.tags.map((tag) => (
            <li key={tag.id} className="flex max-w-full items-center rounded-tag bg-bg pl-2.5">
              <span className="truncate">{tag.name}</span>
              <button
                type="button"
                aria-label={t("detail.tags.remove", { name: tag.name })}
                disabled={busy}
                onClick={() => apply(() => removeTag(space.id, link.id, tag.id))}
                className="grid size-11 shrink-0 place-items-center rounded-tag text-muted hover:text-ink desk:size-8"
              >
                <X aria-hidden strokeWidth={1.6} size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={submit} className="flex gap-2">
        <input
          ref={input}
          autoFocus
          aria-label={t("detail.tags.name")}
          placeholder={t("detail.tags.name")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={30}
          autoComplete="off"
          autoCapitalize="none"
          className="field min-w-0 flex-1"
        />
        <Button type="submit" variant="secondary" disabled={busy} className="desk:min-h-10">
          {t(typed ? "detail.tags.submit" : "done")}
        </Button>
      </form>
      {suggestions.length > 0 && (
        <p className="mt-2 flex flex-wrap gap-1.5">
          {suggestions.map((tag) => (
            <button
              key={tag.id}
              type="button"
              disabled={busy}
              onClick={() => apply(() => addTag(space.id, link.id, tag.name))}
              className={`bg-bg ${tagButton}`}
            >
              {tag.name}
            </button>
          ))}
        </p>
      )}
      {problem && <Problem className="mt-2">{t(problem)}</Problem>}
    </div>
  );
}

function Notes({ link, onChange }: PartProps) {
  return (
    <section tabIndex={-1} aria-label={t("notes.label")} className="outline-none mt-5 border-t border-line pt-4">
      {link.notes.length === 0 && <p className="text-muted">{t("notes.none")}</p>}
      <ul className="flex flex-col gap-4">
        {link.notes.map((note) => (
          <NoteItem key={note.id} link={link} note={note} onChange={onChange} />
        ))}
      </ul>
    </section>
  );
}

function NoteItem({ link, note, onChange }: PartProps & { note: Note }) {
  const { space, refresh } = useSpace();
  const item = useRef<HTMLLIElement>(null);
  // Null while the note is only shown.
  const [draft, setDraft] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useMinute();

  async function apply(change: () => Promise<SharedLink>) {
    setBusy(true);
    setFailed(false);
    try {
      onChange(await change());
      setDraft(null);
      refresh();
    } catch {
      setFailed(true);
    }
    setBusy(false);
  }

  return (
    <li ref={item} className="flex gap-2.5">
      <Avatar person={note.author} />
      <div className="min-w-0 flex-1">
        <p className="flex min-h-6 items-baseline gap-2 text-caption text-muted">
          <span className="truncate font-medium text-ink">{note.mine ? t("you") : note.author.name}</span>
          <span className="shrink-0">{shortTime(note.created_at)}</span>
        </p>
        {draft === null ? (
          <p className="break-words whitespace-pre-wrap">{note.text}</p>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (draft.trim()) void apply(() => editNote(space.id, link.id, note.id, draft));
            }}
          >
            <textarea
              autoFocus
              aria-label={t("notes.edit.label")}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={NOTE_MAX}
              rows={3}
              className="field field-sizing-content max-h-80 min-h-20 resize-none py-2"
            />
            <div className="mt-2 flex gap-2">
              <Button type="submit" disabled={busy || !draft.trim()}>
                {t("save")}
              </Button>
              <Button variant="secondary" disabled={busy} onClick={() => setDraft(null)}>
                {t("cancel")}
              </Button>
            </div>
          </form>
        )}
        {draft === null && (note.mine || isOwner(space)) && (
          <p className="-mb-2 flex gap-3 text-caption">
            {note.mine && (
              <TextButton disabled={busy} onClick={() => setDraft(note.text)}>
                {t("edit")}
              </TextButton>
            )}
            <TextButton
              aria-label={note.mine ? undefined : t("notes.delete.label", { name: firstName(note.author.name) })}
              aria-haspopup="dialog"
              disabled={busy}
              onClick={() => setAsking(true)}
            >
              {t("delete")}
            </TextButton>
          </p>
        )}
        {failed && <Problem className="mt-2">{t("error.retry")}</Problem>}
        {asking && (
          <ConfirmDialog
            title={t("notes.delete.title")}
            body={t("notes.delete.body")}
            confirm={t("notes.delete.yes")}
            cancel={t("keep")}
            onConfirm={() =>
              void apply(async () => {
                const next = await deleteNote(space.id, link.id, note.id);
                item.current?.closest("section")?.focus({ preventScroll: true });
                return next;
              })
            }
            onClose={() => setAsking(false)}
          />
        )}
      </div>
    </li>
  );
}

// Stays at the bottom of the panel, under a long talk.
function Reply({ link, onChange }: PartProps) {
  const { space, refresh } = useSpace();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<MessageKey | null>(null);
  // Kept until the note is sent, so trying again never adds it twice.
  const id = useRef<string | null>(null);
  const label = t(space.members.length > 1 ? "notes.reply" : "notes.add", { space: space.name });

  async function send(event: FormEvent) {
    event.preventDefault();
    if (busy || !text.trim()) return;
    // An earlier try is in the list already, so this is another note.
    const arrived = link.notes.find((note) => note.id === id.current);
    if (arrived) id.current = null;
    if (arrived?.text === text.trim()) {
      setText("");
      setProblem(null);
      return;
    }
    setBusy(true);
    setProblem(null);
    id.current ??= crypto.randomUUID();
    try {
      let next = await addNote(space.id, link.id, { id: id.current, text });
      // An earlier try did arrive, with what was written then.
      const sent = next.notes.find((note) => note.id === id.current);
      if (sent && sent.text !== text.trim()) next = await editNote(space.id, link.id, sent.id, text);
      onChange(next);
      // What was typed meanwhile stays.
      setText((now) => (now === text ? "" : now));
      id.current = null;
      refresh();
    } catch (err) {
      const full = err instanceof ApiError && err.code === "too_many_notes";
      if (!isSignedOut(err)) setProblem(full ? "notes.full" : "error.retry");
    }
    setBusy(false);
  }

  return (
    <form
      onSubmit={send}
      className="sticky bottom-0 border-t border-line bg-bg px-5 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]"
    >
      <div className="flex items-end gap-2">
        <textarea
          aria-label={label}
          placeholder={label}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={NOTE_MAX}
          rows={1}
          className="field field-sizing-content max-h-40 min-w-0 flex-1 resize-none py-2.5"
        />
        <Button type="submit" disabled={busy || !text.trim()} className="desk:min-h-10">
          {t("form.send")}
        </Button>
      </div>
      {problem && <Problem className="mt-2">{t(problem)}</Problem>}
    </form>
  );
}
