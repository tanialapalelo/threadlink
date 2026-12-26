"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/button";
import { TextPage } from "@/components/text-page";
import { ApiError, isSignedOut } from "@/lib/api";
import { t } from "@/lib/messages";
import { useSpace } from "@/lib/space-context";
import { leaveSpace, otherName } from "@/lib/spaces";
import { clearUnsent, unsentKey } from "@/lib/unsent";

export const stayClass =
  "inline-flex min-h-[50px] items-center justify-center rounded-input border border-line px-4 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

// Says exactly what happens before anything does.
export function Leave() {
  const router = useRouter();
  const { me, space } = useSpace();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // After the other person left, this one is the last: then it is all deleted.
  const other = space.closed ? null : otherName(space);

  async function leave() {
    setBusy(true);
    setFailed(false);
    try {
      await leaveSpace(space.id);
    } catch (err) {
      // Gone already, for example in another tab.
      if (!(err instanceof ApiError && err.status === 404)) {
        if (!isSignedOut(err)) setFailed(true);
        setBusy(false);
        return;
      }
    }
    clearUnsent(unsentKey(me.id, space.id));
    router.replace("/welcome");
  }

  return (
    <TextPage
      back="/space"
      title={other ? t("leave.title", { name: other }) : t("leave.title.alone")}
      bottom={
        <>
          {failed && <p role="alert">{t("error.retry")}</p>}
          <Button onClick={leave} disabled={busy} className="h-[50px]">
            {t("leave.yes")}
          </Button>
          <Link href="/space" className={stayClass}>
            {t("leave.no")}
          </Link>
        </>
      }
    >
      {other ? (
        <>
          <ul className="list-disc space-y-2 pl-5 text-muted">
            <li>{t("leave.access")}</li>
            <li>{t("leave.other", { name: other })}</li>
            <li>{t("leave.nobody")}</li>
            <li>{t("leave.deleted", { name: other })}</li>
          </ul>
          <p className="mt-4">{t("leave.final")}</p>
        </>
      ) : (
        <p className="text-muted">{t("leave.alone")}</p>
      )}
    </TextPage>
  );
}
