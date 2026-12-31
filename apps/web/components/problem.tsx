import type { ReactNode } from "react";

/** One sentence about what did not work. Screen readers say it at once. */
export function Problem({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <p role="alert" className={`text-danger ${className}`}>
      {children}
    </p>
  );
}
