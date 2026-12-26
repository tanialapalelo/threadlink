import { Nav } from "@/components/nav";
import { AskAboutNotifications } from "@/components/notifications/ask";
import { OfflineBanner } from "@/components/offline-banner";
import { SessionGate } from "./session-gate";
import { SpaceGate } from "./space-gate";

// Below 900px: one column that scrolls with the page, and a bottom tab bar.
// From 900px: the rail, and beside it a page or a list with the open link.
export default function ShellLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="min-h-dvh min-[900px]:grid min-[900px]:h-dvh min-[900px]:grid-cols-[220px_minmax(0,1fr)]">
      <Nav />
      <main className="min-w-0 pb-[calc(57px+env(safe-area-inset-bottom))] min-[900px]:flex min-[900px]:min-h-0 min-[900px]:flex-col min-[900px]:overflow-y-auto min-[900px]:pb-0">
        <OfflineBanner />
        <SessionGate>
          <SpaceGate>
            {children}
            <AskAboutNotifications />
          </SpaceGate>
        </SessionGate>
      </main>
    </div>
  );
}
