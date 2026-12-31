import type { ReactNode } from "react";

// Nothing to show here, and what to do about it.
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mx-auto max-w-[420px] px-6 py-20 text-center text-muted">
      <h2 className="text-title font-semibold break-words text-ink">{title}</h2>
      {children}
    </div>
  );
}
