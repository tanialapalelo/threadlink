import type { ReactNode } from "react";
import { Logo } from "./logo";

// A page before the app itself: one box in the middle, the logo above it.
export function PlainPage({ title, body, children }: { title: string; body?: ReactNode; children?: ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col bg-bg px-5 py-6 desk:bg-soft desk:px-8">
      <Logo className="text-ink" />
      <div className="mx-auto my-auto w-full max-w-[460px] py-10 desk:rounded-sheet desk:border desk:border-line desk:bg-bg desk:p-9">
        <h1 className="text-headline font-semibold break-words">{title}</h1>
        {body && <div className="mt-2 text-[15px] leading-6 text-muted">{body}</div>}
        {children && <div className="mt-7 flex flex-col gap-4">{children}</div>}
      </div>
    </main>
  );
}
