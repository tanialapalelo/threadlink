"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ButtonLink } from "@/components/button";
import { Problem } from "@/components/problem";
import { TextPage } from "@/components/text-page";
import { ApiError, isSignedOut } from "@/lib/api";
import { t } from "@/lib/messages";
import { useSpace } from "@/lib/space-context";
import { firstName, isOwner, leaveSpace } from "@/lib/spaces";
import { readUnsent, removeUnsent, unsentKey } from "@/lib/unsent";

// Says exactly what happens before anything does.
export function Leave() {
  const router = useRouter();
  const { me, space } = useSpace();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const alone = space.members.length === 1;
  // The members come in the order in which they joined.
  const next = isOwner(space) ? space.members.find((m) => !m.you) : undefined;
  const back = `/spaces/${space.id}/members`;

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
    const key = unsentKey(me.id, space.id);
    for (const link of readUnsent(key)) removeUnsent(key, link.id);
    // Reads the spaces again, and goes to another one or the first step.
    router.replace("/");
  }

  return (
    <TextPage
      back={back}
      title={t("leave.title", { space: space.name })}
      bottom={
        <>
          <Button variant="danger" onClick={leave} disabled={busy}>
            {t("leave.yes")}
          </Button>
          <ButtonLink variant="secondary" href={back}>
            {t("leave.no")}
          </ButtonLink>
        </>
      }
      problem={failed && <Problem>{t("error.retry")}</Problem>}
    >
      {alone ? (
        <p>{t("leave.alone")}</p>
      ) : (
        <ul className="list-disc space-y-2 pl-5">
          <li>{t("leave.access")}</li>
          <li>{t("leave.others")}</li>
          {next && <li>{t("leave.owner", { name: firstName(next.name) })}</li>}
          <li>{t("leave.back")}</li>
        </ul>
      )}
    </TextPage>
  );
}
