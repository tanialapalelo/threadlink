"use client";

import { useState } from "react";
import { t, type MessageKey } from "@/lib/messages";
import { joinLink } from "@/lib/spaces";
import { Button } from "./button";

// Share and copy for one invite. Render it in the browser only: it reads the
// address and whether there is a share menu.
export function InviteActions({ code, className = "" }: { code: string; className?: string }) {
  const [note, setNote] = useState<MessageKey | null>(null);
  const canShare = typeof navigator.share === "function";

  async function copy() {
    try {
      await navigator.clipboard.writeText(joinLink(code));
      setNote("invite.copied");
    } catch {
      setNote("invite.copy.failed");
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className={`grid gap-2 ${className}`}>
        {canShare && (
          // Closing the share menu without sharing is not a problem to report.
          <Button onClick={() => void navigator.share({ url: joinLink(code) }).catch(() => {})}>
            {t("invite.share")}
          </Button>
        )}
        <Button variant={canShare ? "secondary" : "primary"} onClick={copy}>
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
