"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/button";
import { askAboutNotifications } from "@/components/notifications/ask";
import { Sheet, useSheetClose } from "@/components/sheet";
import { t } from "@/lib/messages";
import { useSpace } from "@/lib/space-context";
import { LinkForm } from "./link-form";

// Opens the form for a link. The app never reads the clipboard by itself.
export function AddLink() {
  const { space } = useSpace();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  return (
    <>
      <Button aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Plus aria-hidden strokeWidth={1.6} size={18} />
        {t("links.add")}
      </Button>
      {open && (
        <Sheet
          title={t("form.title", { space: space.name })}
          onClose={() => {
            setOpen(false);
            // Only once this sheet is gone, so the two never meet.
            if (sent) askAboutNotifications();
            setSent(false);
          }}
        >
          <SheetForm spaceId={space.id} onSent={() => setSent(true)} />
        </Sheet>
      )}
    </>
  );
}

function SheetForm({ spaceId, onSent }: { spaceId: string; onSent: () => void }) {
  const close = useSheetClose();
  return (
    <LinkForm
      spaceId={spaceId}
      onSent={() => {
        onSent();
        close();
      }}
    />
  );
}
