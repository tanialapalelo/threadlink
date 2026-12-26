"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/button";
import { TextField } from "@/components/text-field";
import { TextPage } from "@/components/text-page";
import { api, ApiError, isSignedOut } from "@/lib/api";
import { t } from "@/lib/messages";
import { forgetDevice } from "@/lib/push";
import { useSpace } from "@/lib/space-context";
import { deleteAccount, otherName } from "@/lib/spaces";
import { clearUnsent } from "@/lib/unsent";
import { stayClass } from "../leave/leave";

// A word is typed first, so it cannot happen by accident.
export function DeleteAccount() {
  const router = useRouter();
  const { me, space } = useSpace();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const unclear = useRef(false);
  const other = space.closed ? null : otherName(space);
  const word = t("delete.word");
  const ready = typed.trim().toLowerCase() === word.toLowerCase();

  async function remove() {
    setBusy(true);
    setFailed(false);
    try {
      await deleteAccount();
    } catch (err) {
      // Signed out means done only if an earlier try got no clear answer: that
      // one may have worked. Otherwise the session ended, and nothing was deleted.
      if (!(isSignedOut(err) && unclear.current)) {
        unclear.current ||= err instanceof ApiError && (err.kind === "network" || err.kind === "server");
        setFailed(true);
        setBusy(false);
        return;
      }
    }
    clearUnsent(me.id);
    await forgetDevice();
    await api.logout().catch(() => api.forget()); // drops the cookie
    router.replace("/signin?deleted=1");
  }

  return (
    <TextPage
      back="/space"
      title={t("delete.title")}
      bottom={
        <>
          {failed && <p role="alert">{t("error.retry")}</p>}
          <Button onClick={remove} disabled={!ready || busy} className="h-[50px]">
            {t("delete.yes")}
          </Button>
          <Link href="/space" className={stayClass}>
            {t("delete.no")}
          </Link>
        </>
      }
    >
      <ul className="list-disc space-y-2 pl-5 text-muted">
        <li>{other ? t("delete.leave", { name: other }) : t("delete.leave.alone")}</li>
        <li>{other ? t("delete.links", { name: other }) : t("delete.links.alone")}</li>
        <li>{t("delete.notes")}</li>
      </ul>
      <p className="mt-4 mb-6 text-muted">{t("delete.final")}</p>
      <TextField
        label={t("delete.label", { word })}
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
      />
    </TextPage>
  );
}
