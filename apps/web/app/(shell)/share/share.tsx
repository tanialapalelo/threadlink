"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { LinkForm } from "@/components/links/link-form";
import { askAboutNotifications } from "@/components/notifications/ask";
import { Problem } from "@/components/problem";
import { Page } from "@/components/shell/page";
import { useAccount } from "@/lib/account-context";
import { startSpace } from "@/lib/last-space";
import { t } from "@/lib/messages";
import { firstAddress } from "@/lib/web-address";

type Props = {
  texts: (string | null)[];
  /** The space to choose at first. */
  spaceId: string | null;
};

// Where a link shared from another app arrives, and the add page on a phone.
export function Share({ texts, spaceId }: Props) {
  const router = useRouter();
  const { me } = useAccount();
  const fieldId = useId();
  // Decided once: what somebody writes must never move to another space by itself.
  const [chosen, setChosen] = useState(() => (me.spaces.some((s) => s.id === spaceId) ? spaceId : startSpace(me)));
  const space = me.spaces.find((s) => s.id === chosen);
  const none = me.spaces.length === 0;
  const address = firstAddress(texts);

  // Nowhere to send it yet. The address stays in the history for afterwards.
  useEffect(() => {
    if (none) router.push("/welcome");
  }, [none, router]);
  if (none || !chosen) return null;
  return (
    <Page 
      title={me.spaces.length === 1 && space ? t("form.title", { space: space.name }) : t("links.add")}
      back={space ? `/spaces/${space.id}` : "/spaces"}
    >
      <div className="max-w-[560px]">
        {texts.some(Boolean) && !address && (
          <p role="status" className="mb-4 rounded-control bg-soft px-3.5 py-3">
            {t("share.nothing")}
          </p>
        )}
        {(me.spaces.length > 1 || !space) && (
          <div className="mb-4 flex flex-col gap-1.5">
            <label htmlFor={fieldId} className="font-medium">
              {t("share.space")}
            </label>
            <select id={fieldId} value={space?.id ?? ""} onChange={(e) => setChosen(e.target.value)} className="field">
              {!space && <option value="">{t("share.space.choose")}</option>}
              {me.spaces.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
            {!space && <Problem>{t("share.space.gone")}</Problem>}
          </div>
        )}
        <LinkForm
          spaceId={chosen}
          blocked={!space}
          initialUrl={address ?? ""}
          onSent={() => {
            router.replace(`/spaces/${chosen}`);
            askAboutNotifications();
          }}
        />
      </div>
    </Page>
  );
}
