import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { SpaceGate } from "@/app/(shell)/space-gate";
import * as push from "@/lib/push";
import { json, spaceApi, together } from "@/test-helpers";
import { NotificationSettings } from "./settings";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const stored = {
  links: true, notes: true, quiet: false, quiet_from: "22:00", quiet_until: "07:00", timezone: "UTC", public_key: "k",
};

function renderSettings(device: push.DeviceState, status = stored) {
  vi.spyOn(push, "deviceState").mockResolvedValue(device);
  const api = spaceApi(together, {
    "GET /notifications": () => json(200, status),
    "PUT /notifications": (init) => json(200, { ...JSON.parse(String(init.body)), public_key: "k" }),
  });
  render(
    <SpaceGate>
      <NotificationSettings />
    </SpaceGate>,
  );
  return api;
}

test("switches save at once, with every setting and the timezone", async () => {
  const api = renderSettings("on");
  fireEvent.click(await screen.findByRole("switch", { name: "When Ardi adds a note" }));
  fireEvent.click(screen.getByRole("switch", { name: "Quiet hours" }));
  fireEvent.change(screen.getByLabelText("From"), { target: { value: "23:15" } });

  await waitFor(() => expect(api.calls("PUT /notifications")).toHaveLength(3));
  expect(JSON.parse(String(api.calls("PUT /notifications")[2][1]?.body))).toEqual({
    links: true, notes: false, quiet: true, quiet_from: "23:15", quiet_until: "07:00", timezone: expect.any(String),
  });
});

test("a change that is not saved goes back and says so", async () => {
  const api = renderSettings("on");
  api.routes["PUT /notifications"] = () => json(500, {});
  const links = await screen.findByRole("switch", { name: "When Ardi sends a link" });
  fireEvent.click(links);
  expect(await screen.findByRole("alert")).toBeInTheDocument();
  await waitFor(() => expect(links).toHaveAttribute("aria-checked", "true"));
});

test.each([
  ["blocked", /^Your browser is blocking/],
  ["ios", /^On iPhone, notifications work after/],
  ["none", /can’t show notifications/],
  ["off", /^Notifications are off on this device/],
] as const)("%s says what to do", async (device, text) => {
  renderSettings(device);
  expect(await screen.findByText(text)).toBeInTheDocument();
});

test("a server without a key says so", async () => {
  renderSettings("off", { ...stored, public_key: "" });
  expect(await screen.findByText("Notifications aren’t set up on this server.")).toBeInTheDocument();
});
