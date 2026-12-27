"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { iconShape } from "@/components/icon-button";
import { t } from "@/lib/messages";

// Whether a list was the page before this one, so Close can go back for real
// and the browser's own Back button keeps making sense.
let fromList = false;
export function leftList() {
  fromList = true;
}

/** Closes the open link: to the list it came from, or to `href`. */
export function BackToList({ href }: { href: string }) {
  const router = useRouter();
  return (
    <Link
      href={href}
      scroll={false}
      aria-label={t("detail.close")}
      title={t("detail.close")}
      onClick={(e) => {
        if (!fromList) return;
        fromList = false;
        e.preventDefault();
        router.back();
      }}
      className={iconShape}
    >
      <X aria-hidden strokeWidth={1.6} size={18} />
    </Link>
  );
}
