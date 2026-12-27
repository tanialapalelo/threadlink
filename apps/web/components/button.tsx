import Link from "next/link";
import type { ButtonHTMLAttributes, ComponentProps } from "react";

const variants = {
  primary: "border-accent bg-accent text-bg enabled:hover:border-accent-strong enabled:hover:bg-accent-strong",
  secondary: "border-line bg-bg text-ink enabled:hover:bg-soft",
  danger: "border-danger bg-danger text-bg enabled:hover:border-danger-strong enabled:hover:bg-danger-strong",
};
const linkHover = {
  primary: "hover:border-accent-strong hover:bg-accent-strong",
  secondary: "hover:bg-soft",
  danger: "hover:bg-danger-strong",
};

type Variant = { variant?: keyof typeof variants };

// 44px for a finger, 36px for a mouse.
const shape =
  "inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-control border px-3.5 text-body font-medium whitespace-nowrap transition-colors desk:min-h-9 desk:min-w-9";

// A disabled button keeps its label, so it never jumps while something is being sent.
export function Button({
  variant = "primary",
  type = "button",
  className = "",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & Variant) {
  return (
    <button
      type={type}
      className={`${shape} ${variants[variant]} disabled:cursor-not-allowed disabled:border-disabled disabled:bg-disabled disabled:text-muted ${className}`}
      {...rest}
    />
  );
}

/** Looks like a button, but goes to a page. */
export function ButtonLink({ variant = "primary", className = "", ...rest }: ComponentProps<typeof Link> & Variant) {
  return <Link className={`${shape} ${variants[variant]} ${linkHover[variant]} ${className}`} {...rest} />;
}

/** The same for an address outside the app, which opens in a new tab. */
export function ButtonAnchor({ variant = "primary", className = "", children, ...rest }: ComponentProps<"a"> & Variant) {
  return (
    <a
      target="_blank"
      rel="noopener noreferrer"
      className={`${shape} ${variants[variant]} ${linkHover[variant]} ${className}`}
      {...rest}
    >
      {children}
    </a>
  );
}

export function TextButton({ type = "button", className = "", ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      className={`min-h-11 min-w-11 rounded-tag text-left font-medium text-accent-ink enabled:hover:underline disabled:cursor-not-allowed disabled:text-muted desk:min-h-8 desk:min-w-0 ${className}`}
      {...rest}
    />
  );
}
