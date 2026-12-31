"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { iconShape } from "@/components/icon-button";
import { t } from "@/lib/messages";

// The filters of the list that was the page before this one, or null. With them
// unchanged Close can go back for real, and the browser's own Back button keeps
// making sense.
let before: string | null = null;
/** Call it with the address of the link that is opened from a list. */
export function leftList(href: string) {
  before = new URL(href, window.location.origin).search;
}

/** Closes the open link: to the list it came from, or to `href`. */
export function BackToList({ href }: { href: string }) {
  const router = useRouter();
  return (
    <Link
      href={href}
      replace
      scroll={false}
      aria-label={t("detail.close")}
      title={t("detail.close")}
      onClick={(e) => {
        const same = before === window.location.search;
        before = null;
        if (!same) return;
        e.preventDefault();
        router.back();
      }}
      className={iconShape}
    >
      <X aria-hidden strokeWidth={1.6} size={18} />
    </Link>
  );
}
