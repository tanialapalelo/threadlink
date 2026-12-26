"use client";

import { useState } from "react";
import { askAboutNotifications } from "@/components/notifications/ask";
import { Sheet, useSheetClose } from "@/components/sheet";
import { t } from "@/lib/messages";
import { useSpace } from "@/lib/space-context";
import { otherName } from "@/lib/spaces";
import { LinkForm } from "./link-form";

export function sendTitle(name: string | null): string {
  return name ? t("form.title", { name }) : t("form.title.alone");
}

// The field under the feed. It opens the sheet; the app never reads the
// clipboard by itself.
export function AddLink() {
  const { space } = useSpace();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  if (space.closed) return null;

  return (
    <div className="sticky bottom-[calc(57px+env(safe-area-inset-bottom))] z-[5] mt-auto border-t border-line bg-bg px-5 py-2.5 min-[900px]:bottom-0">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex min-h-[46px] w-full items-center rounded-input border border-line bg-surface px-3.5 text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        {t("feed.paste")}
      </button>
      {open && (
        <Sheet
          title={sendTitle(otherName(space))}
          onClose={() => {
            setOpen(false);
            // Only once this sheet is gone, so the two never meet.
            if (sent) askAboutNotifications();
            setSent(false);
          }}
        >
          <SheetForm onSent={() => setSent(true)} />
        </Sheet>
      )}
    </div>
  );
}

function SheetForm({ onSent }: { onSent: () => void }) {
  const close = useSheetClose();
  return (
    <LinkForm
      onSent={() => {
        onSent();
        close();
      }}
    />
  );
}
