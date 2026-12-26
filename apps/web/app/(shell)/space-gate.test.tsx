import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { fakeApi, json } from "@/test-helpers";
import { SpaceGate } from "./space-gate";

// One router for every render, as in Next.js.
const router = vi.hoisted(() => ({ replace: vi.fn() }));
const { replace } = router;
vi.mock("next/navigation", () => ({ useRouter: () => router }));

afterEach(() => {
  vi.unstubAllGlobals();
  replace.mockReset();
});

function renderGate() {
  render(
    <SpaceGate>
      <p>space page</p>
    </SpaceGate>,
  );
}

test("shows the page to a person with a space", async () => {
  fakeApi({ "GET /me": () => json(200, { name: "Maya", space_id: "s1" }) });
  renderGate();

  expect(await screen.findByText("space page")).toBeInTheDocument();
  expect(replace).not.toHaveBeenCalled();
});

test("sends a person without a space to /welcome", async () => {
  fakeApi({ "GET /me": () => json(200, { name: "Maya", space_id: null }) });
  renderGate();

  await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/welcome"));
  expect(screen.queryByText("space page")).not.toBeInTheDocument();
});

test("a server error shows Try again, and trying again works", async () => {
  const api = fakeApi({ "GET /me": () => json(500, {}) });
  renderGate();

  const retry = await screen.findByRole("button", { name: "Try again" });
  expect(replace).not.toHaveBeenCalled();

  api.routes["GET /me"] = () => json(200, { name: "Maya", space_id: "s1" });
  fireEvent.click(retry);
  expect(await screen.findByText("space page")).toBeInTheDocument();
});
