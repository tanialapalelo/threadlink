import type { ButtonHTMLAttributes } from "react";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" };

const variants = {
  primary: "bg-ink text-bg border-ink disabled:border-disabled disabled:bg-disabled disabled:text-muted",
  secondary: "bg-transparent text-ink border-line disabled:text-muted",
};

// A disabled button keeps its label, so it never jumps while something is being sent.
export function Button({ variant = "primary", type = "button", className = "", ...rest }: Props) {
  return (
    <button
      type={type}
      className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-input border px-4 text-body font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed ${variants[variant]} ${className}`}
      {...rest}
    />
  );
}
