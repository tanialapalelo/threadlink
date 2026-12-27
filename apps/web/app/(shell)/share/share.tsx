"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { LinkForm } from "@/components/links/link-form";
import { askAboutNotifications } from "@/components/notifications/ask";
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
  const [chosen, setChosen] = useState(spaceId);
  const space = me.spaces.find((s) => s.id === chosen) ?? me.spaces.find((s) => s.id === startSpace(me));
  const address = firstAddress(texts);

  // Nowhere to send it yet. The address stays in the history for afterwards.
  useEffect(() => {
    if (!space) router.push("/welcome");
  }, [space, router]);
  if (!space) return null;
  return (
    <Page title={me.spaces.length > 1 ? t("links.add") : t("form.title", { space: space.name })} back={`/spaces/${space.id}`}>
      <div className="max-w-[560px]">
        {texts.some(Boolean) && !address && (
          <p role="status" className="mb-4 rounded-control bg-soft px-3.5 py-3">
            {t("share.nothing")}
          </p>
        )}
        {me.spaces.length > 1 && (
          <div className="mb-4 flex flex-col gap-1.5">
            <label htmlFor={fieldId} className="font-medium">
              {t("share.space")}
            </label>
            <select id={fieldId} value={space.id} onChange={(e) => setChosen(e.target.value)} className="field">
              {me.spaces.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        )}
        <LinkForm
          spaceId={space.id}
          initialUrl={address ?? ""}
          onSent={() => {
            router.replace(`/spaces/${space.id}`);
            askAboutNotifications();
          }}
        />
      </div>
    </Page>
  );
}
