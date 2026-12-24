import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { OfflineBanner } from "@/components/offline-banner";
import { t, type MessageKey } from "@/lib/messages";
import { BannersDemo, ButtonsDemo, LoadingDemo, ProblemDemo, SheetDemo, SwitchDemo } from "./demo";

// Read on every request, not when the app is built: only `docker-compose.qa.yml` turns it on.
export const dynamic = "force-dynamic";

function Part({ title, children }: { title: MessageKey; children: ReactNode }) {
  return (
    <section className="mb-10 border-t border-line pt-5">
      <h2 className="mb-4 font-serif text-[23px] leading-tight font-medium">{t(title)}</h2>
      {children}
    </section>
  );
}

// A page to see the shared parts before a screen uses them. A 404 unless SHOW_PARTS=true.
export default function PartsPage() {
  if (process.env.SHOW_PARTS !== "true") notFound();
  return (
    <main className="mx-auto max-w-[560px] px-5 py-8">
      <h1 className="mb-8 font-serif text-headline font-medium">{t("parts.title")}</h1>
      <Part title="parts.sheet">
        <SheetDemo />
      </Part>
      <Part title="parts.buttons">
        <ButtonsDemo />
      </Part>
      <Part title="parts.banners">
        <BannersDemo />
        {/* Shows itself when the connection drops. */}
        <OfflineBanner />
      </Part>
      <Part title="parts.switches">
        <SwitchDemo />
      </Part>
      <Part title="parts.loading">
        <LoadingDemo />
      </Part>
      <Part title="parts.problem">
        <ProblemDemo />
      </Part>
    </main>
  );
}
