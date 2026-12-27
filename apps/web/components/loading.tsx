"use client";

import { useEffect, useState } from "react";
import { t } from "@/lib/messages";

const DELAY_MS = 300;

function Shape({ className }: { className: string }) {
  // Pulses only when the person allows motion.
  return <div data-shape className={`rounded-tag bg-placeholder motion-safe:animate-pulse ${className}`} />;
}

// Show this only while loading. Quick answers never flash it: the shapes wait 300 ms.
// Data already on screen should stay and not be replaced by this.
export function Loading({ cards = false }: { cards?: boolean }) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setLate(true), DELAY_MS);
    return () => clearTimeout(id);
  }, []);
  if (!late) return null;
  if (!cards) {
    return (
      <div role="status" aria-label={t("loading.label")} className="flex flex-col gap-3 p-6">
        <Shape className="h-5 w-2/5" />
        <Shape className="h-4 w-4/5" />
        <Shape className="h-4 w-3/5" />
      </div>
    );
  }
  return (
    <div
      role="status"
      aria-label={t("loading.label")}
      className="grid gap-4 desk:grid-cols-[repeat(auto-fill,minmax(256px,1fr))] desk:gap-5"
    >
      {["w-4/5", "w-3/5", "w-2/3", "w-3/4"].map((line) => (
        <div key={line} className="overflow-hidden rounded-card border border-line">
          <div data-shape className="aspect-video bg-placeholder motion-safe:animate-pulse" />
          <div className="flex flex-col gap-2.5 p-4">
            <Shape className={`h-4 ${line}`} />
            <Shape className="h-3.5 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}
