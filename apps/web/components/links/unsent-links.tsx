"use client";

import { useState, useSyncExternalStore } from "react";
import { TextButton } from "@/components/button";
import { Problem } from "@/components/problem";
import { useAccount } from "@/lib/account-context";
import { ApiError, isSignedOut } from "@/lib/api";
import { t, type MessageKey } from "@/lib/messages";
import { useSpace } from "@/lib/space-context";
import { onUnsentChange, readUnsent, removeUnsent, resend, unsentKey, type Unsent } from "@/lib/unsent";
import { useMinute } from "@/lib/use-minute";
import { shortTime } from "@/lib/when";
import { sendProblem } from "./link-form";

export function useUnsent(spaceId: string): { key: string; links: Unsent[] } {
  const { me } = useAccount();
  const key = unsentKey(me.id, spaceId);
  const links = useSyncExternalStore(
    onUnsentChange,
    () => readUnsent(key),
    () => readUnsent(""),
  );
  return { key, links };
}

// Links that only this device has, before the ones of the space.
export function UnsentLinks() {
  const { space } = useSpace();
  const { key, links } = useUnsent(space.id);
  return links.map((link) => <UnsentCard key={link.id} storageKey={key} link={link} />);
}

function UnsentCard({ storageKey, link }: { storageKey: string; link: Unsent }) {
  const { space, refresh } = useSpace();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<MessageKey | null>(null);
  useMinute();

  async function tryAgain() {
    setBusy(true);
    setProblem(null);
    try {
      await resend(storageKey, space.id, link);
      refresh();
    } catch (err) {
      if (!isSignedOut(err)) {
        setProblem(err instanceof ApiError && err.kind === "network" ? "unsent.offline" : sendProblem(err));
      }
      setBusy(false);
    }
  }

  return (
    <li className="flex flex-col rounded-card border border-dashed border-control-off p-4">
      <p className="text-caption text-muted">
        {t("unsent.label")}, {shortTime(link.at)}
      </p>
      <p className="mt-1 truncate text-card font-medium">{new URL(link.url).hostname.replace(/^www\./, "")}</p>
      {link.note && <p className="mt-2 line-clamp-3 break-words">{link.note}</p>}
      {problem && <Problem className="mt-2">{t(problem)}</Problem>}
      <div className="mt-auto flex gap-4 pt-2">
        <TextButton onClick={tryAgain} disabled={busy}>
          {t("problem.retry")}
        </TextButton>
        <TextButton onClick={() => removeUnsent(storageKey, link.id)} disabled={busy}>
          {t("unsent.remove")}
        </TextButton>
      </div>
    </li>
  );
}
