"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button, ButtonLink } from "@/components/button";
import { Problem } from "@/components/problem";
import { TextField } from "@/components/text-field";
import { TextPage } from "@/components/text-page";
import { useAccount } from "@/lib/account-context";
import { api, ApiError, isSignedOut } from "@/lib/api";
import { t } from "@/lib/messages";
import { forgetDevice } from "@/lib/push";
import { deleteAccount } from "@/lib/spaces";
import { clearUnsent } from "@/lib/unsent";

// A word is typed first, so it cannot happen by accident.
export function DeleteAccount() {
  const router = useRouter();
  const { me } = useAccount();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const unclear = useRef(false);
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
      back="/account"
      title={t("delete.title")}
      bottom={
        <>
          <Button variant="danger" onClick={remove} disabled={!ready || busy}>
            {t("delete.yes")}
          </Button>
          <ButtonLink variant="secondary" href="/account">
            {t("delete.no")}
          </ButtonLink>
        </>
      }
      problem={failed && <Problem>{t("error.retry")}</Problem>}
    >
      <ul className="list-disc space-y-2 pl-5">
        <li>{t("delete.spaces")}</li>
        <li>{t("delete.links")}</li>
        <li>{t("delete.notes")}</li>
      </ul>
      <p className="mt-4 mb-6">{t("delete.final")}</p>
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
