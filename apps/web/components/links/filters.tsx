"use client";

import { LayoutGrid, List, Search, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { linkTypes, type LinkType } from "@/lib/links";
import { useListView } from "@/lib/list-view";
import { t } from "@/lib/messages";
import { useSpace, useSpaceIfAny } from "@/lib/space-context";
import { firstName } from "@/lib/spaces";
import { useTags } from "@/lib/use-links";

const TYPING_PAUSE_MS = 250;
// The API takes no more. They are enough to find a pasted title.
const MAX_WORDS = 10;
const TAGS_SHOWN = 4;

/** What a list shows. It is in the address, so Back and a reload keep it. */
export type Filters = { q: string; unread: boolean; type: LinkType | ""; tag: string; from: string };

export function readFilters(params: URLSearchParams): Filters {
  const type = params.get("type") as LinkType;
  return {
    q: params.get("q") ?? "",
    unread: params.get("view") === "unread",
    type: linkTypes.includes(type) ? type : "",
    tag: params.get("tag") ?? "",
    from: params.get("from") ?? "",
  };
}

/** The filters as the end of an address of this app, with its "?". */
export function writeFilters({ q, unread, type, tag, from }: Filters): string {
  const params = new URLSearchParams();
  if (q.trim()) params.set("q", q.trim());
  if (unread) params.set("view", "unread");
  if (type) params.set("type", type);
  if (tag) params.set("tag", tag);
  if (from) params.set("from", from);
  return params.size ? `?${params}` : "";
}

export function wordsOf(q: string): string[] {
  return q.split(/\s+/).filter(Boolean).slice(0, MAX_WORDS);
}

/** The same for the API. Empty when nothing is filtered. */
export function spaceQuery({ q, unread, type, tag, from }: Filters): string {
  const params = new URLSearchParams();
  const words = wordsOf(q);
  if (words.length) params.set("q", words.join(" "));
  if (unread) params.set("unseen", "true");
  if (type) params.set("type", type);
  if (tag) params.set("tag", tag);
  if (from) params.set("from", from);
  return params.toString();
}

/** Searches while typing, after a pause. Beside a space it stays in that space. */
export function SearchField({ className = "", autoFocus = false }: { className?: string; autoFocus?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const space = useSpaceIfAny()?.space;
  const filters = readFilters(useSearchParams());
  const [text, setText] = useState(filters.q);
  const [asked, setAsked] = useState<string[]>([]);
  // Changed by something else than typing, such as Back or Show all.
  const [shown, setShown] = useState(filters.q);
  if (shown !== filters.q) {
    setShown(filters.q);
    // What this field asked for can arrive while more is typed.
    if (asked.includes(filters.q)) setAsked(asked.slice(asked.indexOf(filters.q) + 1));
    else if (text.trim() !== filters.q) setText(filters.q);
  }
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    // Leaving through a link must not be undone by words typed just before.
    const onClick = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest("a")) clearTimeout(timer.current);
    };
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      clearTimeout(timer.current);
    };
  }, []);

  function show(q: string) {
    clearTimeout(timer.current);
    if (q.trim() !== filters.q) setAsked((now) => [...now, q.trim()]);
    router.replace(pathname + writeFilters({ ...filters, q }), { scroll: false });
  }
  const label = space ? t("search.space", { space: space.name }) : t("search.label");

  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        show(text);
      }}
      className={className}
    >
      <label className="flex min-h-11 items-center gap-2 rounded-control bg-soft pl-3 text-muted focus-within:outline-2 focus-within:outline-accent desk:min-h-9">
        <Search aria-hidden strokeWidth={1.6} size={18} className="shrink-0" />
        <input
          type="search"
          aria-label={label}
          placeholder={label}
          value={text}
          autoFocus={autoFocus}
          maxLength={200}
          autoComplete="off"
          autoCapitalize="none"
          onChange={(e) => {
            const q = e.target.value;
            setText(q);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => show(q), TYPING_PAUSE_MS);
          }}
          className="min-w-0 flex-1 truncate bg-transparent text-[16px] text-ink outline-none placeholder:text-muted desk:text-body [&::-webkit-search-cancel-button]:hidden"
        />
        {text ? (
          <button
            type="button"
            aria-label={t("search.clear")}
            onClick={() => {
              setText("");
              show("");
            }}
            className="grid size-9 shrink-0 place-items-center rounded-control hover:text-ink"
          >
            <X aria-hidden strokeWidth={1.6} size={16} />
          </button>
        ) : (
          <span className="w-1" />
        )}
      </label>
    </form>
  );
}

const chip =
  "inline-flex min-h-11 shrink-0 items-center rounded-control px-3 whitespace-nowrap text-muted transition-colors hover:bg-soft focus-visible:outline-offset-[-2px] aria-[current]:bg-accent-soft aria-[current]:font-medium aria-[current]:text-accent-ink desk:min-h-8";

const plain = { unread: false, type: "", tag: "" } as const;

/** What to show of a space, who sent it, and cards or rows. */
export function FilterRow({ filters }: { filters: Filters }) {
  const router = useRouter();
  const { space, unseen } = useSpace();
  const { tags } = useTags(space.id);
  const at = `/spaces/${space.id}`;
  const shownTags = (tags ?? []).filter((tag) => tag.links > 0).slice(0, TAGS_SHOWN);
  // One that is chosen elsewhere, such as on the page with all tags.
  const chosen = tags?.find((tag) => tag.id === filters.tag);
  if (chosen && !shownTags.includes(chosen)) shownTags.push(chosen);

  const allShown = shownTags.length === (tags ?? []).length;

  const item = (label: string, part: Partial<Filters>, current: boolean) => (
    <Link
      key={label}
      href={at + writeFilters({ ...filters, ...plain, ...part })}
      scroll={false}
      aria-current={current ? "true" : undefined}
      className={chip}
    >
      {label}
    </Link>
  );
  return (
    <div className="flex shrink-0 items-center gap-1 overflow-x-auto px-3 py-1.5 [scrollbar-width:none] desk:overflow-visible desk:px-5 desk:py-3">
      <nav
        aria-label={t("filter.label")}
        className="flex items-center gap-1 [scrollbar-width:none] desk:min-w-0 desk:flex-1 desk:overflow-x-auto"
      >
        {item(t("filter.all"), {}, !filters.unread && !filters.type && !filters.tag)}
        {item(unseen ? t("filter.unread.count", { n: String(unseen) }) : t("filter.unread"), { unread: true }, filters.unread)}
        {item(t("types.video"), { type: "video" }, filters.type === "video")}
        {item(t("types.article"), { type: "article" }, filters.type === "article")}
        {shownTags.map((tag) => item(tag.name, { tag: tag.id }, filters.tag === tag.id))}
        {!allShown && (
          <Link href={`${at}/tags`} className={chip}>
            {t("filter.tags")}
          </Link>
        )}
      </nav>
      <div className="ml-auto flex shrink-0 items-center gap-2 pl-3">
        {(space.members.length > 1 || filters.from) && (
          <Select
            label={t("filter.from")}
            value={filters.from}
            onChange={(from) => router.replace(at + writeFilters({ ...filters, from }), { scroll: false })}
            options={[
              { value: "", label: t("filter.from.any") },
              ...space.members.map((m) => ({
                value: m.id,
                label: m.you ? t("filter.from.you") : t("filter.from.name", { name: firstName(m.name) }),
              })),
              ...(filters.from && !space.members.some((m) => m.id === filters.from)
                ? [{ value: filters.from, label: t("filter.from.left") }]
                : []),
            ]}
          />
        )}
        <ViewSwitch />
      </div>
    </div>
  );
}

type SelectProps<T extends string> = {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
};

/** The browser's own menu, which works with every kind of input. */
export function Select<T extends string>({ label, value, options, onChange }: SelectProps<T>) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
      className={`min-h-11 max-w-40 truncate rounded-control border bg-bg px-2.5 text-[16px] desk:min-h-8 desk:text-body ${value ? "border-accent text-accent-ink" : "border-line text-muted"}`}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

/** Cards or rows. A phone always has cards. */
export function ViewSwitch() {
  const [view, setView] = useListView();
  const options = [
    { id: "cards", label: t("view.cards"), Icon: LayoutGrid },
    { id: "rows", label: t("view.rows"), Icon: List },
  ] as const;
  return (
    <div role="group" aria-label={t("view.label")} className="hidden rounded-control border border-line p-0.5 desk:flex">
      {options.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          aria-label={label}
          title={label}
          aria-pressed={view === id}
          onClick={() => setView(id)}
          className="grid h-7 w-8 place-items-center rounded-tag text-muted transition-colors hover:text-ink aria-pressed:bg-soft aria-pressed:text-ink"
        >
          <Icon aria-hidden strokeWidth={1.6} size={16} />
        </button>
      ))}
    </div>
  );
}
