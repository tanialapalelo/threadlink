"use client";

import { useSyncExternalStore } from "react";
import { t } from "@/lib/messages";
import { Banner } from "./banner";

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

function isOnline() {
  return navigator.onLine;
}

// The server cannot know, so it renders as online and the browser corrects it.
function assumeOnline() {
  return true;
}

export function OfflineBanner() {
  const online = useSyncExternalStore(subscribe, isOnline, assumeOnline);
  if (online) return null;
  return <Banner>{t("offline.banner")}</Banner>;
}
