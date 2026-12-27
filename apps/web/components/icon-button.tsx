import type { ButtonHTMLAttributes } from "react";

export const iconShape =
  "grid size-11 shrink-0 place-items-center rounded-control text-muted transition-colors hover:bg-soft hover:text-ink desk:size-9";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { label: string };

// An icon that can be tapped. The label is for screen readers, and shows as a
// tooltip with a mouse.
export function IconButton({ label, className = "", type = "button", ...rest }: Props) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`${iconShape} disabled:cursor-not-allowed ${className}`}
      {...rest}
    />
  );
}
