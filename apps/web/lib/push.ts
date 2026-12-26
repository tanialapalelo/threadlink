// Notifications on this device: asking the browser, and telling the API where
// to send them.

import { api } from "./api";

export type Settings = {
  links: boolean;
  notes: boolean;
  quiet: boolean;
  quiet_from: string;
  quiet_until: string;
  timezone: string;
};
/** `public_key` is empty when this server sends no notifications. */
export type Status = Settings & { public_key: string };

export async function getStatus(): Promise<Status> {
  return (await api.request("/notifications")) as Status;
}

export async function putSettings(settings: Settings): Promise<Status> {
  return (await api.request("/notifications", { method: "PUT", body: JSON.stringify(settings) })) as Status;
}

/**
 * - `ios`: only works once the app is on the Home Screen.
 * - `none`: this browser cannot show notifications.
 */
export type DeviceState = "on" | "off" | "blocked" | "ios" | "none";

export async function deviceState(): Promise<DeviceState> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return isIOS() ? "ios" : "none";
  }
  if (Notification.permission === "denied") return "blocked";
  if (Notification.permission !== "granted") return "off";
  return (await subscription()) ? "on" : "off";
}

export function isIOS(): boolean {
  // An iPad says it is a Mac, but a Mac has no touch screen.
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Mac") && navigator.maxTouchPoints > 1);
}

export function isAndroid(): boolean {
  return navigator.userAgent.includes("Android");
}

async function subscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker?.getRegistration();
  return (await registration?.pushManager?.getSubscription()) ?? null;
}

/** Installs the service worker, which shows notifications when the app is closed. */
export async function registerWorker(): Promise<void> {
  await navigator.serviceWorker?.register("/sw.js", { updateViaCache: "none" });
}

/**
 * Asks the browser, and tells the API. Call it from a tap, or browsers refuse
 * to ask.
 */
export async function turnOn(publicKey: string): Promise<DeviceState> {
  const answer = await Notification.requestPermission();
  if (answer === "denied") return "blocked";
  if (answer !== "granted") return "off";
  await registerWorker();
  const { pushManager } = await navigator.serviceWorker.ready;
  const options = { userVisibleOnly: true, applicationServerKey: publicKey };
  let device: PushSubscription;
  try {
    device = await pushManager.subscribe(options);
  } catch (err) {
    // One from an older key of the server is in the way.
    const old = await pushManager.getSubscription();
    if (!old) throw err;
    await old.unsubscribe();
    device = await pushManager.subscribe(options);
  }
  await tellApi(device);
  return "on";
}

async function tellApi(device: PushSubscription): Promise<void> {
  await api.request("/notifications/devices", { method: "POST", body: JSON.stringify(device) });
}

/**
 * Says that the person signed in here now still uses this device. The API
 * stops writing to devices it has not heard of for a month.
 */
export async function confirmDevice(): Promise<void> {
  const device = await subscription();
  if (!device) return;
  const { public_key } = await getStatus();
  if (!public_key) return;
  // With another key than this server has now, no message would arrive.
  if (keyOf(device) === public_key.replace(/=+$/, "")) await tellApi(device);
  else await turnOn(public_key);
}

function keyOf(device: PushSubscription): string {
  const bytes = new Uint8Array(device.options.applicationServerKey ?? new ArrayBuffer(0));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

/** Before logging out: the API stops writing to this device. */
export async function removeDevice(): Promise<void> {
  const device = await subscription();
  if (!device) return;
  await api.request("/notifications/devices/remove", {
    method: "POST",
    body: JSON.stringify({ endpoint: device.endpoint }),
  });
}

/**
 * After a session ended: this browser takes no more messages, and the ones on
 * screen go. The next person here is asked again. Never fails.
 */
export async function forgetDevice(): Promise<void> {
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    for (const shown of (await registration?.getNotifications?.()) ?? []) shown.close();
    await (await subscription())?.unsubscribe();
  } catch {
    // The API drops the device once it has not been confirmed for a month.
  }
}
