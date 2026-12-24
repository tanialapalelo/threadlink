"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { t } from "@/lib/messages";

export function LogOut() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function handleLogOut() {
    setBusy(true);
    setFailed(false);
    try {
      await api.logout();
      router.replace("/signin");
    } catch {
      // The session is still valid on the server, so the person stays signed in.
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <div className="mx-5 border-t border-line">
      <button
        type="button"
        onClick={handleLogOut}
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
    </div>
  );
}
