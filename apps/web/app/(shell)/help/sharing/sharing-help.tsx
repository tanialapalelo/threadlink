"use client";

import { useSyncExternalStore } from "react";
import { TextPage } from "@/components/text-page";
import { t, type MessageKey } from "@/lib/messages";
import { isAndroid, isIOS } from "@/lib/push";

const never = () => () => {};

function phone(): "android" | "iphone" | "computer" {
  if (isAndroid()) return "android";
  return isIOS() ? "iphone" : "computer";
}

const android: MessageKey[] = ["help.android.1", "help.android.2", "help.android.3"];
const iphone: MessageKey[] = ["help.iphone.1", "help.iphone.2", "help.iphone.3"];
const iphoneByHand: MessageKey[] = ["help.iphone.copy.1", "help.iphone.copy.2", "help.iphone.copy.3"];

// How to send links from other apps, for the phone in use.
export function SharingHelp({ shortcutUrl }: { shortcutUrl: string | null }) {
  const device = useSyncExternalStore(never, phone, () => null);
  if (!device) return null;

  if (device === "android") {
    return (
      <TextPage back="/space" title={t("help.android.title")}>
        <p className="text-muted">{t("help.android.body")}</p>
        <Steps steps={android} />
      </TextPage>
    );
  }
  if (device === "computer") {
    return (
      <TextPage back="/space" title={t("help.computer.title")}>
        <p className="text-muted">{t("help.computer.body")}</p>
      </TextPage>
    );
  }
  return (
    <TextPage
      back="/space"
      title={t("help.iphone.title")}
      bottom={
        shortcutUrl && (
          <a
            href={shortcutUrl}
            className="inline-flex min-h-[50px] items-center justify-center rounded-input bg-ink px-4 font-medium text-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            {t("help.iphone.get")}
          </a>
        )
      }
    >
      <p className="text-muted">{t(shortcutUrl ? "help.iphone.body" : "help.iphone.copy.body")}</p>
      <Steps steps={shortcutUrl ? iphone : iphoneByHand} />
    </TextPage>
  );
}

function Steps({ steps }: { steps: MessageKey[] }) {
  return (
    <ol className="mt-5 list-decimal space-y-3 pl-5 marker:font-serif marker:text-muted">
      {steps.map((step) => (
        <li key={step} className="pl-1.5">
          {t(step)}
        </li>
      ))}
    </ol>
  );
}
