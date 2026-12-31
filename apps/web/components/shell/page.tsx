import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { iconShape } from "@/components/icon-button";
import { StaleBanner } from "@/components/stale-banner";
import { t } from "@/lib/messages";

export const bar =
  "sticky top-0 z-[5] flex min-h-14 shrink-0 items-center gap-4 border-b border-line bg-bg px-4 desk:static desk:min-h-16 desk:px-6";

type Props = {
  title: string;
  /** Where the arrow goes. Without it there is none. */
  back?: string;
  /** At the end of the bar. */
  end?: ReactNode;
  children: ReactNode;
};

// A page with its title in the bar at the top.
export function Page({ title, back, end, children }: Props) {
  return (
    <>
      <header className={bar}>
        {back && (
          <Link href={back} aria-label={t("back")} className={`-ml-2 ${iconShape}`}>
            <ArrowLeft aria-hidden strokeWidth={1.6} size={18} />
          </Link>
        )}
        <h1 tabIndex={-1} className={`outline-none line-clamp-2 min-w-0 py-1 text-title font-semibold break-words ${back ? "-ml-2" : ""}`}>{title}</h1>
        {end && <div className="ml-auto flex shrink-0 items-center gap-2">{end}</div>}
      </header>
      <StaleBanner />
      <div className="px-4 py-5 desk:min-h-0 desk:flex-1 desk:overflow-y-auto desk:p-6">{children}</div>
    </>
  );
}

/** A box on a page, with a title of its own. */
export function Panel({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-card border border-line p-4 desk:p-5">
      <h2 className="text-card font-semibold">{title}</h2>
      {hint && <p className="mt-0.5 text-muted">{hint}</p>}
      {children}
    </section>
  );
}
