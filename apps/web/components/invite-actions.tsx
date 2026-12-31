"use client";

import { Copy, Share } from "lucide-react";
import { useState } from "react";
import { t, type MessageKey } from "@/lib/messages";
import { joinLink } from "@/lib/spaces";
import { Button } from "./button";

// Share and copy for one invite. Render it in the browser only: it reads the
// address and whether there is a share menu.
export function InviteActions({ code }: { code: string }) {
  const [note, setNote] = useState<MessageKey | null>(null);
  // A computer can have a share menu too, but there people copy.
  const canShare = typeof navigator.share === "function" && navigator.maxTouchPoints > 0;

  async function copy() {
    try {
      await navigator.clipboard.writeText(joinLink(code));
      setNote("invite.copied");
    } catch {
      setNote("invite.copy.failed");
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap gap-2 *:flex-1">
        {canShare && (
          // Closing the share menu without sharing is not a problem to report.
          <Button onClick={() => void navigator.share({ url: joinLink(code) }).catch(() => {})}>
            <Share aria-hidden strokeWidth={1.6} size={18} />
            {t("invite.share")}
          </Button>
        )}
        <Button variant={canShare ? "secondary" : "primary"} onClick={copy}>
          <Copy aria-hidden strokeWidth={1.6} size={18} />
          {t("invite.copy")}
        </Button>
      </div>
      {/* Always there: screen readers miss a status that appears with its text already in it. */}
      <p role="status" className="text-caption text-muted empty:sr-only">
        {note && t(note)}
      </p>
      {note === "invite.copy.failed" && <p className="text-caption break-all select-all">{joinLink(code)}</p>}
    </div>
  );
}
