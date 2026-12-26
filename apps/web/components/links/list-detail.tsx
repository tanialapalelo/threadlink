"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { t } from "@/lib/messages";

// The list and the open link. From 900px they stand side by side. On a phone
// the link covers the list, which keeps its place underneath.
export function ListDetail({ list, children }: { list: ReactNode; children: ReactNode }) {
  const open = Boolean(useParams().linkId);
  return (
    <div className="min-[900px]:grid min-[900px]:min-h-0 min-[900px]:flex-1 min-[900px]:grid-cols-[360px_minmax(0,1fr)] min-[1200px]:grid-cols-[400px_minmax(0,1fr)]">
      <div
        className={`flex min-h-[calc(100dvh-57px-env(safe-area-inset-bottom))] flex-col min-[900px]:min-h-0 min-[900px]:overflow-y-auto min-[900px]:border-r min-[900px]:border-line ${open ? "max-[899px]:invisible" : ""}`}
      >
        {list}
      </div>
      <aside
        aria-label={t("detail.label")}
        className={`max-[899px]:fixed max-[899px]:inset-0 max-[899px]:z-10 max-[899px]:overscroll-contain max-[899px]:bg-bg min-[900px]:min-h-0 overflow-y-auto ${open ? "" : "max-[899px]:hidden"}`}
      >
        {children}
      </aside>
    </div>
  );
}

// Whether the list was the page before this one, so Back can go there for real
// and the browser's own Back button keeps making sense.
let fromList = false;
export function leftList() {
  fromList = true;
}

/** The list a link was opened from, with its search or segment. */
export function useListAddress(list: "/feed" | "/saved"): string {
  const query = useSearchParams().toString();
  return query ? `${list}?${query}` : list;
}

const backClass =
  "-ml-3 grid size-11 place-items-center rounded-input focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink";

/** An arrow to `href`, or to the page before when that is the list. */
export function BackToList({ href }: { href: string }) {
  const router = useRouter();
  return (
    <Link
      href={href}
      scroll={false}
      aria-label={t("back")}
      onClick={(e) => {
        if (!fromList) return;
        fromList = false;
        e.preventDefault();
        router.back();
      }}
      className={backClass}
    >
      <ArrowLeft aria-hidden strokeWidth={1.5} size={22} />
    </Link>
  );
}

export function BackLink({ href }: { href: string }) {
  return (
    <Link href={href} aria-label={t("back")} className={backClass}>
      <ArrowLeft aria-hidden strokeWidth={1.5} size={22} />
    </Link>
  );
}
