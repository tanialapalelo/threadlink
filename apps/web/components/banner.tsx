import type { ReactNode } from "react";

// A line under the header. Screen readers hear it when it appears.
export function Banner({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="m-0 border-b border-line bg-notice px-5 py-3.5 text-body">
      {children}
    </p>
  );
}
