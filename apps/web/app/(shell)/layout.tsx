import { Nav } from "@/components/nav";
import { OfflineBanner } from "@/components/offline-banner";
import { t } from "@/lib/messages";
import { SessionGate } from "./session-gate";
import { SpaceGate } from "./space-gate";

// Below 900px: one column and a bottom tab bar. From 900px: rail, list column, detail pane.
export default function ShellLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="min-h-dvh min-[900px]:grid min-[900px]:grid-cols-[220px_360px_1fr]">
      <Nav />
      <main className="peer min-w-0 min-[900px]:has-[[data-wide]]:col-span-2 min-[900px]:has-[[data-wide]]:border-r-0 pb-[calc(56px+env(safe-area-inset-bottom))] min-[900px]:border-r min-[900px]:border-line min-[900px]:pb-0">
        <OfflineBanner />
        <SessionGate>
          <SpaceGate>{children}</SpaceGate>
        </SessionGate>
      </main>
      <aside aria-label={t("detail.label")} className="hidden min-[900px]:block min-[900px]:peer-has-[[data-wide]]:hidden" />
    </div>
  );
}
