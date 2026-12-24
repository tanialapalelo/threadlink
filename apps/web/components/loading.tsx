"use client";

import { useEffect, useState } from "react";
import { t } from "@/lib/messages";

const DELAY_MS = 300;

function Shape({ className }: { className: string }) {
  // Pulses only when the person allows motion.
  return <div data-shape className={`rounded bg-placeholder motion-safe:animate-pulse ${className}`} />;
}

function Row({ title, line }: { title: string; line: string }) {
  return (
    <div className="border-b border-line px-5 py-4">
      <Shape className="h-[13px] w-14" />
      <Shape className={`my-3 h-[17px] ${title}`} />
      <div className="flex items-center gap-3">
        <Shape className="size-12 shrink-0 rounded-control" />
        <div className="flex-1">
          <Shape className={`mb-2 h-[13px] ${line}`} />
          <Shape className="h-[13px] w-1/3" />
        </div>
      </div>
    </div>
  );
}

// Show this only while loading. Quick answers never flash it: the shapes wait 300 ms.
// Data already on screen should stay and not be replaced by this.
export function LoadingFeed() {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setLate(true), DELAY_MS);
    return () => clearTimeout(id);
  }, []);
  if (!late) return null;
  return (
    <div role="status" aria-label={t("loading.label")}>
      <Row title="w-[88%]" line="w-4/5" />
      <Row title="w-2/3" line="w-[92%]" />
      <Row title="w-3/4" line="w-[70%]" />
    </div>
  );
}
