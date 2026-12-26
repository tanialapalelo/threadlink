import type { ButtonHTMLAttributes } from "react";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { label: string };

// An icon that can be tapped. The label is for screen readers.
export function IconButton({ label, className = "", type = "button", ...rest }: Props) {
  return (
    <button
      type={type}
      aria-label={label}
      className={`grid size-11 shrink-0 place-items-center rounded-input focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink disabled:cursor-not-allowed ${className}`}
      {...rest}
    />
  );
}
