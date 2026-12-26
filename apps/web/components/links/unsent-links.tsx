"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { ApiError, isSignedOut } from "@/lib/api";
import { t, type MessageKey } from "@/lib/messages";
import { useSpace } from "@/lib/space-context";
import { onUnsentChange, readUnsent, removeUnsent, resend, resendAll, unsentKey, type Unsent } from "@/lib/unsent";
import { useMinute } from "@/lib/use-minute";
import { shortTime } from "@/lib/when";
import { sendProblem } from "./link-form";
import { ruleColour } from "./person";
import { Thumb } from "./thumb";

export function useUnsent(): { key: string; links: Unsent[] } {
  const { me, space } = useSpace();
  const key = unsentKey(me.id, space.id);
  const links = useSyncExternalStore(
    onUnsentChange,
    () => readUnsent(key),
    () => readUnsent(""),
  );
  return { key, links };
}

/** Sends what is waiting when the app opens and when the connection returns. */
export function useSendWaiting() {
  const { me, space, refresh } = useSpace();
  const key = unsentKey(me.id, space.id);
  useEffect(() => {
    async function sendAll() {
      if (await resendAll(key, space.id)) refresh();
    }
    const send = () => void sendAll();
    send();
    window.addEventListener("online", send);
    return () => window.removeEventListener("online", send);
  }, [key, space.id, refresh]);
}

// Links that only this device has, on top of the feed.
export function UnsentLinks() {
  const { key, links } = useUnsent();
  return links.map((link) => <UnsentRow key={link.id} storageKey={key} link={link} />);
}

function UnsentRow({ storageKey, link }: { storageKey: string; link: Unsent }) {
  const { space, refresh } = useSpace();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<MessageKey | null>(null);
  useMinute();
  const domain = new URL(link.url).hostname.replace(/^www\./, "");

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
    <li className="border-b border-line py-3.5 pr-5 pl-[26px]">
      <p className="flex justify-between text-caption text-muted">
        <span>{t("space.you")}</span>
        <span>{shortTime(link.at)}</span>
      </p>
      {link.note && (
        <p
          className={`mt-1.5 mb-2.5 line-clamp-2 border-l-2 pl-[11px] font-serif text-[17px] leading-[23px] break-words ${ruleColour(space, true)}`}
        >
          {link.note}
        </p>
      )}
      <div className="mt-2 flex items-center gap-[11px]">
        <Thumb link={{ domain, thumbnail_url: "" }} />
        <div className="min-w-0">
          <b className="block truncate font-medium">{domain}</b>
          <small className="text-caption text-muted">{t("type.link")}</small>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4">
        <span className="mr-auto">{t("unsent.label")}</span>
        <TextButton onClick={() => removeUnsent(storageKey, link.id)} disabled={busy}>
          {t("unsent.remove")}
        </TextButton>
        <TextButton onClick={tryAgain} disabled={busy}>
          {t("problem.retry")}
        </TextButton>
      </div>
      {problem && <p role="alert">{t(problem)}</p>}
    </li>
  );
}

function TextButton(props: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className="min-h-11 min-w-11 font-medium underline underline-offset-3 focus-visible:outline-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:text-muted"
      {...props}
    />
  );
}
