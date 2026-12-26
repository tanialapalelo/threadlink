"use client";

import { Bookmark, Ellipsis, X } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/button";
import { IconButton } from "@/components/icon-button";
import { LoadingFeed } from "@/components/loading";
import { askAboutNotifications } from "@/components/notifications/ask";
import { ServerProblem } from "@/components/server-problem";
import { ConfirmDialog } from "@/components/sheet";
import { ApiError, isSignedOut } from "@/lib/api";
import {
  addTag,
  deleteLink,
  getLink,
  markSeen,
  putNote,
  removeTag,
  setSaved,
  type Link as SharedLink,
} from "@/lib/links";
import { t, type MessageKey } from "@/lib/messages";
import { useSpace } from "@/lib/space-context";
import { otherName } from "@/lib/spaces";
import { useTags } from "@/lib/use-links";
import { useMinute } from "@/lib/use-minute";
import { appName, isWebAddress } from "@/lib/web-address";
import { longTime } from "@/lib/when";
import { NOTE_MAX, sendProblem } from "./link-form";
import { BackToList, useListAddress } from "./list-detail";
import { ruleColour } from "./person";
import { linkTitle, Thumb } from "./thumb";

// The key starts afresh for every link: nothing half typed moves along.
export function LinkDetail({ list }: { list: "/feed" | "/saved" }) {
  const id = String(useParams().linkId);
  return <Detail key={id} id={id} list={list} />;
}

function Detail({ id, list }: { id: string; list: "/feed" | "/saved" }) {
  const { space, version, refresh, readFailed } = useSpace();
  const back = useListAddress(list);
  const router = useRouter();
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
    // On a phone this covers the list, so the focus comes along.
    if (window.matchMedia?.("(max-width: 899px)").matches) heading.current?.focus({ preventScroll: true });
  }, [loaded]);
  useEffect(() => {
    if (!unseen || space.closed || seen.current) return;
    seen.current = true;
    markSeen(space.id, id).then(
      () => {
        refresh();
        askAboutNotifications();
      },
      () => {
        // It stays unseen, and is marked the next time it is opened.
        seen.current = false;
      },
    );
  }, [unseen, space.closed, space.id, id, refresh]);

  const bar = (end?: React.ReactNode) => (
    <div className="flex min-h-11 items-center justify-between px-5 pt-3 min-[900px]:pt-2">
      <span className="min-[900px]:invisible">
        <BackToList href={back} />
      </span>
      {end}
    </div>
  );

  if (link === "loading") return <>{bar()}<LoadingFeed /></>;
  if (link === "problem") {
    return (
      <>
        {bar()}
        <ServerProblem
          onRetry={() => {
            setLink("loading");
            setAttempt((n) => n + 1);
          }}
        />
      </>
    );
  }
  if (link === "missing") return <Missing />;

  return (
    <article className="mx-auto max-w-[680px] pb-12">
      {bar(
        link.mine && (
          <DeleteButton
            onDelete={async () => {
              await deleteLink(space.id, id);
              refresh();
              router.replace(back, { scroll: false });
            }}
          />
        ),
      )}
      <div className="px-5 pt-1 min-[900px]:px-9">
        <Thumb link={link} large />
        <h2
          ref={heading}
          tabIndex={-1}
          className="mt-[18px] mb-1 font-serif text-[24px] leading-[1.2] font-medium tracking-[-0.01em] break-words outline-none"
        >
          {linkTitle(link)}
        </h2>
        <p className="text-caption break-words text-muted">
          <SharedBy link={link} />
        </p>
        <Actions link={link} onChange={setLink} />
        <Tags link={link} onChange={setLink} />
        <Notes link={link} onChange={setLink} />
        {link.saved_by_other && (
          <p className="mt-[22px] text-caption text-muted">
            {t("detail.saved-too", { name: otherName(space) ?? t("person.other") })}
          </p>
        )}
      </div>
    </article>
  );
}

function SharedBy({ link }: { link: SharedLink }) {
  const { space } = useSpace();
  useMinute();
  const time = longTime(link.created_at);
  const by = link.mine
    ? t("detail.by.you", { time })
    : t("detail.by.other", { name: otherName(space) ?? t("person.other"), time });
  const sentence = by[0].toUpperCase() + by.slice(1);
  if (link.preview_pending) return sentence;
  if (!link.title) return t("detail.no-preview", { by: sentence });
  return `${link.domain}, ${by}`;
}

export function Missing() {
  return (
    <div className="px-5 pt-36 text-center">
      <h2 className="mb-5 font-serif text-[22px] leading-tight font-medium">{t("missing.title")}</h2>
      <Link
        href="/feed"
        className="inline-flex min-h-11 items-center justify-center rounded-input bg-ink px-4 font-medium text-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        {t("missing.go")}
      </Link>
    </div>
  );
}

function DeleteButton({ onDelete }: { onDelete: () => Promise<void> }) {
  const [asking, setAsking] = useState(false);
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  return (
    <span className="flex items-center gap-2">
      {state === "failed" && (
        <span role="alert" className="text-caption">
          {t("error.retry")}
        </span>
      )}
      <IconButton
        label={t("detail.more")}
        aria-haspopup="dialog"
        disabled={state === "busy"}
        onClick={() => setAsking(true)}
        className="-mr-3"
      >
        <Ellipsis aria-hidden strokeWidth={1.5} size={22} />
      </IconButton>
      {asking && (
        <ConfirmDialog
          title={t("detail.delete.title")}
          body={t("detail.delete.body")}
          confirm={t("detail.delete.yes")}
          cancel={t("detail.delete.no")}
          onConfirm={() => {
            setState("busy");
            onDelete().catch(() => setState("failed"));
          }}
          onClose={() => setAsking(false)}
        />
      )}
    </span>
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
      <div className="mt-[18px] grid grid-cols-[1fr_auto] gap-2 min-[900px]:flex">
        {isWebAddress(link.url) && (
          <a
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center justify-center rounded-input bg-ink px-4 font-medium text-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            {app ? t("detail.open.app", { app }) : t("detail.open")}
          </a>
        )}
        {!space.closed && (
          <Button variant="secondary" aria-pressed={saved} onClick={toggle} className="gap-2 bg-surface">
            <Bookmark aria-hidden strokeWidth={1.5} size={20} className={saved ? "fill-current" : ""} />
            {t(saved ? "detail.saved" : "detail.save")}
          </Button>
        )}
      </div>
      {failed && (
        <p role="alert" className="mt-2">
          {t("error.retry")}
        </p>
      )}
    </>
  );
}

function Tags({ link, onChange }: PartProps) {
  const { space, refresh } = useSpace();
  const [editing, setEditing] = useState(false);
  if (space.closed && !link.tags.length) return <div className="h-4" />;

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
    <div className="mt-2 mb-3.5 flex flex-wrap items-center gap-x-3.5 text-[14px]">
      {link.tags.map((tag) => (
        <Link
          key={tag.id}
          href={`/feed?tag=${tag.id}`}
          className="flex min-h-11 max-w-full items-center underline decoration-control-off/60 underline-offset-3 focus-visible:outline-2 focus-visible:outline-ink"
        >
          <span className="truncate">{tag.name}</span>
        </Link>
      ))}
      {!space.closed && (
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="min-h-11 text-muted focus-visible:outline-2 focus-visible:outline-ink"
        >
          {t(link.tags.length ? "detail.tags.edit" : "detail.tags.add")}
        </button>
      )}
    </div>
  );
}

function TagEditor({ link, onChange, onDone }: PartProps & { onDone: () => void }) {
  const { space } = useSpace();
  const { tags } = useTags();
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const taken = new Set(link.tags.map((tag) => tag.id));
  const typed = name.trim().toLowerCase();
  const suggestions = (tags ?? [])
    .filter((tag) => !taken.has(tag.id) && tag.name.toLowerCase().includes(typed))
    .slice(0, 5);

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
    <div className="mt-2 mb-3.5 text-[14px]">
      <ul className="flex flex-wrap gap-x-3">
        {link.tags.map((tag) => (
          <li key={tag.id} className="flex max-w-full items-center">
            <span className="truncate">{tag.name}</span>
            <IconButton
              label={t("detail.tags.remove", { name: tag.name })}
              disabled={busy}
              onClick={() => apply(() => removeTag(space.id, link.id, tag.id))}
              className="text-muted"
            >
              <X aria-hidden strokeWidth={1.5} size={16} />
            </IconButton>
          </li>
        ))}
      </ul>
      <form onSubmit={submit} className="flex gap-2">
        <input
          ref={input}
          autoFocus
          aria-label={t("form.tags.placeholder")}
          placeholder={t("form.tags.placeholder")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={30}
          autoComplete="off"
          autoCapitalize="none"
          className="min-h-11 min-w-0 flex-1 rounded-input border border-line bg-surface px-3 text-[16px] focus-visible:outline-2 focus-visible:outline-ink"
        />
        <Button type="submit" variant="secondary" disabled={busy}>
          {t(typed ? "detail.tags.submit" : "tags.done")}
        </Button>
      </form>
      {suggestions.length > 0 && (
        <p className="mt-1 flex flex-wrap items-center gap-x-3.5 text-caption text-muted">
          {t("form.tags.used")}
          {suggestions.map((tag) => (
            <button
              key={tag.id}
              type="button"
              disabled={busy}
              onClick={() => apply(() => addTag(space.id, link.id, tag.name))}
              className="min-h-11 max-w-full truncate text-ink underline decoration-control-off/60 underline-offset-3 focus-visible:outline-2 focus-visible:outline-ink"
            >
              {tag.name}
            </button>
          ))}
        </p>
      )}
      {problem && (
        <p role="alert" className="mt-2">
          {t(problem)}
        </p>
      )}
    </div>
  );
}

function Notes({ link, onChange }: PartProps) {
  const { space } = useSpace();
  // The sender's note first, then the other person's, also while one is empty.
  const order = link.mine ? [true, false] : [false, true];
  const notes = order.map((mine) => ({ mine, text: link.notes.find((n) => n.mine === mine)?.text }));
  const nothing = space.closed && !link.notes.length;
  if (nothing) return null;
  return (
    <section aria-label={t("notes.label")} className="border-t border-line">
      {notes.map(({ mine, text }) =>
        mine ? (
          <OwnNote key="mine" link={link} text={text} onChange={onChange} />
        ) : (
          text && (
            <div key="other" className={`mt-[18px] border-l-2 py-0.5 pl-[13px] ${ruleColour(space, false)}`}>
              <small className="text-caption text-muted">{otherName(space) ?? t("person.other")}</small>
              <p className="mt-0.5 font-serif text-note break-words whitespace-pre-wrap">{text}</p>
            </div>
          )
        ),
      )}
    </section>
  );
}

function OwnNote({ link, text, onChange }: PartProps & { text?: string }) {
  const { space, refresh } = useSpace();
  // Null while the note is only shown.
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (space.closed && !text) return null;

  async function save(next: string) {
    setBusy(true);
    setFailed(false);
    try {
      onChange(await putNote(space.id, link.id, next));
      setDraft(null);
      refresh();
    } catch {
      setFailed(true);
    }
    setBusy(false);
  }

  const problem = failed && (
    <p role="alert" className="mt-2">
      {t("error.retry")}
    </p>
  );
  const small = "min-h-11 min-w-11 text-caption underline underline-offset-3 focus-visible:outline-2 focus-visible:outline-ink";
  return (
    <div className={`mt-[18px] border-l-2 py-0.5 pl-[13px] ${ruleColour(space, true)}`}>
      <div className="flex min-h-5 items-center justify-between text-caption text-muted">
        <span>{t("space.you")}</span>
        {text && draft === null && (
          <button
            type="button"
            disabled={busy}
            onClick={() => (space.closed ? void save("") : setDraft(text))}
            className={`-my-3 text-right ${small}`}
          >
            {t(space.closed ? "notes.delete" : "tags.edit")}
          </button>
        )}
      </div>
      {draft !== null ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save(draft);
          }}
          className="mt-1.5"
        >
          <textarea
            autoFocus
            aria-label={t("notes.add")}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={NOTE_MAX}
            rows={3}
            className="field-sizing-content max-h-80 min-h-20 w-full resize-none rounded-input border border-line bg-surface px-3 py-2 font-serif text-note focus-visible:outline-2 focus-visible:outline-ink"
          />
          <div className="mt-2 flex gap-2">
            <Button type="submit" disabled={busy}>
              {t("space.save")}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => setDraft(null)}>
              {t("space.cancel")}
            </Button>
          </div>
        </form>
      ) : text ? (
        <p className="mt-0.5 font-serif text-note break-words whitespace-pre-wrap">{text}</p>
      ) : (
        <button
          type="button"
          onClick={() => setDraft("")}
          className="min-h-11 w-full text-left font-serif text-note text-muted focus-visible:outline-2 focus-visible:outline-ink"
        >
          {t("notes.add")}
        </button>
      )}
      {problem}
    </div>
  );
}
