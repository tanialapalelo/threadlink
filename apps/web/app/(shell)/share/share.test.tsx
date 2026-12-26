import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { json, spaceApi, together } from "@/test-helpers";
import { SpaceGate } from "../space-gate";
import { Share } from "./share";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
afterEach(() => vi.unstubAllGlobals());

function renderShare(texts: (string | null)[]) {
  const api = spaceApi(together, { "POST /spaces/s1/links": () => json(201, {}) });
  render(
    <SpaceGate>
      <Share texts={texts} />
    </SpaceGate>,
  );
  return api;
}

test("a link inside the shared text is filled in, but never sent by itself", async () => {
  const api = renderShare([null, "Watch this https://example.com/v", "A video"]);
  expect(await screen.findByLabelText("Link")).toHaveValue("https://example.com/v");
  expect(api.calls("POST /spaces/s1/links")).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/feed"));
});

test("text without a link says so", async () => {
  renderShare([null, "just words", null]);
  expect(await screen.findByText("There’s no link in what you shared")).toBeInTheDocument();
  expect(screen.getByLabelText("Link")).toHaveValue("");
});
