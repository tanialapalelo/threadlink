"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useUnsent } from "@/components/links/unsent-links";
import { ConfirmDialog } from "@/components/sheet";
import { api } from "@/lib/api";
import { t } from "@/lib/messages";
import { confirmDevice, forgetDevice, removeDevice } from "@/lib/push";
import { useSpace } from "@/lib/space-context";
import { clearUnsent } from "@/lib/unsent";

export function LogOut() {
  const router = useRouter();
  const { me } = useSpace();
  const { links } = useUnsent();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState(false);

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

  return (
    <div className="mx-5 border-t border-line">
      <button
        type="button"
        onClick={() => (links.length ? setAsking(true) : void logOut())}
        disabled={busy}
        className="flex min-h-14 w-full items-center py-2.5 text-left text-body font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed"
      >
        {t("space.logout")}
      </button>
      {failed && (
        <p role="alert" className="pb-3 text-body">
          {t("space.logout.failed")}
        </p>
      )}
      {asking && (
        <ConfirmDialog
          title={t("space.logout.unsent.title")}
          body={
            links.length === 1 ? t("space.logout.unsent.one") : t("space.logout.unsent", { n: String(links.length) })
          }
          confirm={t("space.logout")}
          cancel={t("space.logout.unsent.no")}
          onConfirm={() => void logOut()}
          onClose={() => setAsking(false)}
        />
      )}
    </div>
  );
}
