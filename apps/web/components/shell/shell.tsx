"use client";

import type { ReactNode } from "react";
import { SessionGate } from "@/app/(shell)/session-gate";
import { AskAboutNotifications } from "@/components/notifications/ask";
import { OfflineBanner } from "@/components/offline-banner";
import { AccountGate } from "./account-gate";
import { BottomNav } from "./bottom-nav";
import { Sidebar } from "./sidebar";

// Below 900px: one column that scrolls with the page, and a bar at the bottom.
// From 900px: the sidebar, and beside it a page that scrolls by itself.
function Frame({ side, bottom, children }: { side?: ReactNode; bottom?: ReactNode; children: ReactNode }) {
  return (
    <div className="desk:grid desk:h-dvh desk:grid-cols-[232px_minmax(0,1fr)] wide:grid-cols-[256px_minmax(0,1fr)]">
      <div className="hidden min-h-0 bg-side text-bg desk:block">{side}</div>
      <main className="flex min-h-dvh min-w-0 flex-col pb-[calc(64px+env(safe-area-inset-bottom))] desk:min-h-0 desk:pb-0">
        <OfflineBanner />
        {children}
      </main>
      {bottom}
    </div>
  );
}

// What is around every signed-in page.
export function Shell({ children }: { children: ReactNode }) {
  return (
    <SessionGate frame={Frame}>
      <AccountGate frame={Frame}>
        <Frame side={<Sidebar />} bottom={<BottomNav />}>
          {children}
          <AskAboutNotifications />
        </Frame>
      </AccountGate>
    </SessionGate>
  );
}
