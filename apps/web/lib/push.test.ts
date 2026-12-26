import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { fakeApi, json } from "@/test-helpers";
import { confirmDevice, forgetDevice } from "./push";

const bytes = new Uint8Array([4, 250, 255, 1]);
const publicKey = "BPr_AQ";

function device(key: Uint8Array) {
  return {
    endpoint: "https://push.example/1",
    options: { applicationServerKey: key.buffer },
    toJSON: () => ({ endpoint: "https://push.example/1" }),
    unsubscribe: vi.fn(async () => true),
  };
}

const shown = { close: vi.fn() };
let current: ReturnType<typeof device> | null;
const subscribe = vi.fn(async () => (current = device(bytes)));

beforeEach(() => {
  const registration = {
    getNotifications: async () => [shown],
    pushManager: { getSubscription: async () => current, subscribe },
  };
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { getRegistration: async () => registration, register: async () => registration, ready: Promise.resolve(registration) },
  });
  vi.stubGlobal("Notification", { permission: "granted", requestPermission: async () => "granted" });
});
afterEach(() => {
  delete (navigator as unknown as { serviceWorker?: unknown }).serviceWorker;
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const post = "POST /notifications/devices";
const api = () =>
  fakeApi({ "GET /notifications": () => json(200, { public_key: publicKey }), [post]: () => new Response(null, { status: 204 }) });

test("a device with the key of the server is only confirmed", async () => {
  current = device(bytes);
  const { calls } = api();
  await confirmDevice();
  expect(subscribe).not.toHaveBeenCalled();
  expect(calls(post)).toHaveLength(1);
});

test("a device with another key subscribes again", async () => {
  current = device(new Uint8Array([1, 2, 3]));
  const { calls } = api();
  await confirmDevice();
  expect(subscribe).toHaveBeenCalled();
  expect(calls(post)).toHaveLength(1);
});

test("after a session the browser is unsubscribed and shows nothing anymore", async () => {
  const old = (current = device(bytes));
  await forgetDevice();
  expect(old.unsubscribe).toHaveBeenCalled();
  expect(shown.close).toHaveBeenCalled();
});
