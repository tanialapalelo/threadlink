import type { ReactNode } from "react";

// A line at the top of the page. Screen readers hear it when it appears.
export function Banner({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="shrink-0 border-b border-line bg-soft px-4 py-2.5 text-body desk:px-6">
      {children}
    </p>
  );
}
