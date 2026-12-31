"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/button";
import { Problem } from "@/components/problem";
import { ConfirmDialog } from "@/components/sheet";
import { useAccount } from "@/lib/account-context";
import { api } from "@/lib/api";
import { t } from "@/lib/messages";
import { confirmDevice, forgetDevice, removeDevice } from "@/lib/push";
import { clearUnsent, countUnsent } from "@/lib/unsent";

export function LogOut() {
  const router = useRouter();
  const { me } = useAccount();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // How many links would be lost, while that is asked.
  const [unsent, setUnsent] = useState(0);

  async function logOut() {
    setBusy(true);
    setFailed(false);
    try {
      // First, while there is a session: this device must not go on showing
      // notifications for somebody who left it.
      await removeDevice();
      await api.logout();
      await forgetDevice();
      clearUnsent(me.id);
      router.replace("/signin");
    } catch {
      // The session is still valid on the server, so the person stays signed in.
      setFailed(true);
      setBusy(false);
      confirmDevice().catch(() => {}); // or on the next start
    }
  }

  function start() {
    const waiting = countUnsent(me.id);
    if (waiting) setUnsent(waiting);
    else void logOut();
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button variant="secondary" onClick={start} disabled={busy}>
        {t("logout")}
      </Button>
      {failed && <Problem className="text-caption">{t("logout.failed")}</Problem>}
      {unsent > 0 && (
        <ConfirmDialog
          title={t("logout.unsent.title")}
          body={unsent === 1 ? t("logout.unsent.one") : t("logout.unsent", { n: String(unsent) })}
          confirm={t("logout")}
          cancel={t("logout.unsent.no")}
          onConfirm={() => void logOut()}
          onClose={() => setUnsent(0)}
        />
      )}
    </div>
  );
}
