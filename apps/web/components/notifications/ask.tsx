"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/button";
import { Sheet, useSheetClose } from "@/components/sheet";
import { t } from "@/lib/messages";
import { confirmDevice, deviceState, getStatus, registerWorker, turnOn } from "@/lib/push";
import { useSpace } from "@/lib/space-context";
import { otherName } from "@/lib/spaces";

const askedKey = "threadlink.asked-about-notifications";
const askEvent = "threadlink:ask-about-notifications";

/** After the first link was sent or opened. Asks at most once on a device. */
export function askAboutNotifications() {
  window.dispatchEvent(new Event(askEvent));
}

function wasAsked(): boolean {
  try {
    return localStorage.getItem(askedKey) !== null;
  } catch {
    return true; // could not remember the answer either
  }
}

function rememberAsked() {
  try {
    localStorage.setItem(askedKey, "1");
  } catch {
    // Storage is off.
  }
}

// Sits in the shell: keeps this device known to the API, and asks once.
export function AskAboutNotifications() {
  const { space } = useSpace();
  const [publicKey, setPublicKey] = useState<string | null>(null);

  useEffect(() => {
    // Neither is needed to use the app, so a failure waits for the next time.
    registerWorker()
      .then(confirmDevice)
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (space.closed) return;
    async function ask() {
      if (wasAsked() || (await deviceState()) !== "off") return;
      const { public_key } = await getStatus();
      if (!public_key) return;
      rememberAsked();
      setPublicKey(public_key);
    }
    const onAsk = () => void ask().catch(() => {});
    window.addEventListener(askEvent, onAsk);
    return () => window.removeEventListener(askEvent, onAsk);
  }, [space.closed]);

  if (!publicKey) return null;
  const name = otherName(space);
  return (
    <Sheet title={name ? t("ask.title", { name }) : t("ask.title.alone")} onClose={() => setPublicKey(null)}>
      <Question publicKey={publicKey} />
    </Sheet>
  );
}

function Question({ publicKey }: { publicKey: string }) {
  const close = useSheetClose();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function yes() {
    setBusy(true);
    setFailed(false);
    try {
      await turnOn(publicKey);
      if (mounted.current) close();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <>
      <p className="mb-5 text-muted">{t("ask.body")}</p>
      <div className="grid gap-2">
        <Button onClick={yes} disabled={busy} className="h-[50px] w-full">
          {t("notifications.turn-on")}
        </Button>
        <Button variant="secondary" onClick={close} className="h-[50px] w-full">
          {t("ask.no")}
        </Button>
        {failed && <p role="alert">{t("error.retry")}</p>}
      </div>
    </>
  );
}
