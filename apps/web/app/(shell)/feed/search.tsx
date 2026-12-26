"use client";

import { Check, ChevronDown, Search as SearchIcon, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/button";
import { Empty, LinkList } from "@/components/links/link-list";
import { Sheet, useSheetClose } from "@/components/sheet";
import { linkTypes, type LinkType, type Sender } from "@/lib/links";
import { t } from "@/lib/messages";
import { useSpace } from "@/lib/space-context";
import { otherName } from "@/lib/spaces";
import { useLinks } from "@/lib/use-links";
import { StaleBanner } from "./banners";

const TYPING_PAUSE_MS = 250;
// The API takes no more. They are enough to find a pasted title.
const MAX_WORDS = 10;

type Filters = { q: string; from: Sender | ""; type: LinkType | "" };

function read(params: URLSearchParams): Filters {
  const from = params.get("from");
  const type = params.get("type") as LinkType;
  return {
    q: params.get("q") ?? "",
    from: from === "me" || from === "other" ? from : "",
    type: linkTypes.includes(type) ? type : "",
  };
}

function write({ q, from, type }: Filters): URLSearchParams {
  const params = new URLSearchParams();
  if (q.trim()) params.set("q", q.trim());
  if (from) params.set("from", from);
  if (type) params.set("type", type);
  return params;
}

// The words and filters are in the address, so Back returns to the same results.
export function Search() {
  const router = useRouter();
  const pathname = usePathname();
  const filters = read(useSearchParams());
  const [text, setText] = useState(filters.q);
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

  function show(next: Filters) {
    clearTimeout(timer.current);
    const params = write(next);
    params.set("view", "search");
    router.replace(`${pathname}?${params}`, { scroll: false });
  }

  const query = write({ ...filters, q: filters.q.split(/\s+/).filter(Boolean).slice(0, MAX_WORDS).join(" ") }).toString();
  return (
    <>
      <div className="z-[5] bg-bg min-[900px]:sticky min-[900px]:top-0">
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            show({ ...filters, q: text });
          }}
          className="flex items-center gap-1 pt-6 pr-2 pl-5 min-[900px]:pt-4"
        >
          <label className="flex min-h-[46px] min-w-0 flex-1 items-center gap-2.5 rounded-input border border-line bg-surface px-3 focus-within:border-ink focus-within:shadow-[0_0_0_1px_var(--color-ink)]">
            <SearchIcon aria-hidden strokeWidth={1.5} size={20} className="shrink-0 text-muted" />
            <input
              type="search"
              aria-label={t("search.label")}
              placeholder={t("search.placeholder")}
              value={text}
              autoFocus
              maxLength={200}
              autoComplete="off"
              autoCapitalize="none"
              onChange={(e) => {
                const q = e.target.value;
                setText(q);
                clearTimeout(timer.current);
                timer.current = setTimeout(() => show({ ...filters, q }), TYPING_PAUSE_MS);
              }}
              className="min-w-0 flex-1 bg-transparent text-[16px] outline-none [&::-webkit-search-cancel-button]:hidden"
            />
          </label>
          <Link
            href="/feed"
            aria-label={t("search.close")}
            className="grid size-11 shrink-0 place-items-center rounded-input focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink"
          >
            <X aria-hidden strokeWidth={1.5} size={20} />
          </Link>
        </form>
        <FilterButtons filters={{ ...filters, q: text }} onChange={show} />
        <StaleBanner />
      </div>
      {query && <Results filters={filters} query={query} onShowAll={() => show({ q: filters.q, from: "", type: "" })} />}
    </>
  );
}

function FilterButtons({ filters, onChange }: { filters: Filters; onChange: (filters: Filters) => void }) {
  const { space } = useSpace();
  const name = otherName(space) ?? t("person.other");
  const senders = [
    { value: "", label: t("search.from.any") },
    { value: "other", label: t("search.from.other", { name }) },
    { value: "me", label: t("search.from.me") },
  ] as const;
  const types = [
    { value: "", label: t("search.type.any") },
    ...linkTypes.map((type) => ({ value: type, label: t(`types.${type}`) })),
  ] as const;
  return (
    <div className="flex gap-2 border-b border-line px-5 pt-2 pb-3">
      <Filter
        title={t("search.from.title")}
        options={senders}
        value={filters.from}
        onChange={(from) => onChange({ ...filters, from })}
      />
      <Filter
        title={t("search.type.title")}
        options={types}
        value={filters.type}
        onChange={(type) => onChange({ ...filters, type })}
      />
    </div>
  );
}

type FilterProps<T extends string> = {
  title: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
};

function Filter<T extends string>({ title, options, value, onChange }: FilterProps<T>) {
  const [open, setOpen] = useState(false);
  const chosen = useRef<T | null>(null);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          chosen.current = null;
          setOpen(true);
        }}
        className={`flex min-h-11 min-w-0 items-center gap-1.5 rounded-control border bg-surface pr-2.5 pl-3 text-[14px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${value ? "border-ink font-medium" : "border-line"}`}
      >
        <span className="truncate">{options.find((o) => o.value === value)?.label}</span>
        <ChevronDown aria-hidden strokeWidth={1.5} size={16} className="shrink-0" />
      </button>
      {open && (
        <Sheet
          title={title}
          // Closing goes back in history, so the address changes after it.
          onClose={() => {
            setOpen(false);
            if (chosen.current !== null && chosen.current !== value) onChange(chosen.current);
          }}
        >
          <Options
            title={title}
            options={options}
            value={value}
            onChoose={(option) => {
              chosen.current = option;
            }}
          />
        </Sheet>
      )}
    </>
  );
}

function Options<T extends string>({
  title,
  options,
  value,
  onChoose,
}: Omit<FilterProps<T>, "onChange"> & { onChoose: (value: T) => void }) {
  const close = useSheetClose();
  return (
    <ul aria-label={title}>
      {options.map((option) => (
        <li key={option.value} className="border-b border-line last:border-b-0">
          <button
            type="button"
            aria-pressed={option.value === value}
            data-autofocus={option.value === value ? "" : undefined}
            onClick={() => {
              onChoose(option.value);
              close();
            }}
            className="flex min-h-[52px] w-full items-center justify-between text-left text-[16px] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink aria-pressed:font-medium"
          >
            {option.label}
            {option.value === value && <Check aria-hidden strokeWidth={1.5} size={20} />}
          </button>
        </li>
      ))}
    </ul>
  );
}

function Results({ filters, query, onShowAll }: { filters: Filters; query: string; onShowAll: () => void }) {
  const list = useLinks(`links?${query}&count=true`);
  // The words of the results on screen, which can be one search behind.
  const words = filters.q.split(/\s+/).filter(Boolean).slice(0, MAX_WORDS);
  const total = list.page?.total ?? 0;
  return (
    <>
      <p role="status" className="px-[26px] pt-3 text-caption text-muted empty:hidden">
        {list.page && total > 0 && (total === 1 ? t("count.link") : t("count.links", { n: String(total) }))}
      </p>
      <LinkList
        list={list}
        at="/feed"
        words={words}
        empty={<NoMatch filters={filters} others={list.page?.total_anywhere ?? 0} onShowAll={onShowAll} />}
      />
    </>
  );
}

function NoMatch({ filters, others, onShowAll }: { filters: Filters; others: number; onShowAll: () => void }) {
  const { space } = useSpace();
  const kind = filters.type ? t(`types.${filters.type}`).toLowerCase() : t("types.link");
  const name = otherName(space) ?? t("person.other");
  const what =
    filters.from === "me"
      ? t("search.none.me", { kind })
      : filters.from === "other"
        ? t("search.none.other", { kind, name })
        : kind;
  const filtered = Boolean(filters.from || filters.type);
  return (
    <Empty title={filters.q ? t("search.none.match", { what, q: filters.q }) : t("search.none", { what })}>
      {filtered && others > 0 && (
        <>
          <p className="mt-1.5 mb-5 text-muted">
            {filters.q
              ? others === 1
                ? t("search.others.match.one")
                : t("search.others.match", { n: String(others) })
              : others === 1
                ? t("search.others.one")
                : t("search.others", { n: String(others) })}
          </p>
          <Button variant="secondary" onClick={onShowAll}>
            {others === 1 ? t("search.all.one") : t("search.all", { n: String(others) })}
          </Button>
        </>
      )}
    </Empty>
  );
}
