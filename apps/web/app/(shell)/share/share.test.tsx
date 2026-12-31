import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { aPerson, json, renderPage, spaceApi, together } from "@/test-helpers";
import { Share } from "./share";

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
afterEach(() => vi.unstubAllGlobals());

const family = { ...together, id: "s2", name: "Family" };

function renderShare(texts: (string | null)[], spaces = [together], spaceId: string | null = null) {
  const api = spaceApi(together, {
    "GET /me": () => json(200, aPerson(spaces)),
    "GET /spaces/s2/tags": () => json(200, { tags: [] }),
    "POST /spaces/s1/links": () => json(201, {}),
    "POST /spaces/s2/links": () => json(201, {}),
  });
  renderPage(<Share texts={texts} spaceId={spaceId} />);
  return api;
}

test("a link inside the shared text is filled in, but never sent by itself", async () => {
  const api = renderShare([null, "Watch this https://example.com/v", "A video"]);
  expect(await screen.findByLabelText("Link")).toHaveValue("https://example.com/v");
  expect(screen.queryByLabelText("Space")).not.toBeInTheDocument();
  expect(api.calls("POST /spaces/s1/links")).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/spaces/s1"));
});

test("with several spaces the person chooses, and what they typed stays", async () => {
  const api = renderShare(["https://example.com/v", null, null], [together, family], "s2");
  expect(await screen.findByLabelText("Space")).toHaveValue("s2");
  fireEvent.change(screen.getByLabelText("Note optional"), { target: { value: "Look" } });
  fireEvent.change(screen.getByLabelText("Space"), { target: { value: "s1" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(api.calls("POST /spaces/s1/links")).toHaveLength(1));
  expect(String(api.calls("POST /spaces/s1/links")[0][1]?.body)).toContain("Look");
  expect(api.calls("POST /spaces/s2/links")).toHaveLength(0);
});

test("a space the person was removed from is never swapped for another", async () => {
  const api = renderShare(["https://example.com/v", null, null], [together, family], "s2");
  fireEvent.change(await screen.findByLabelText("Note optional"), { target: { value: "For family" } });
  api.routes["GET /me"] = () => json(200, aPerson([together]));
  fireEvent(window, new Event("online"));
  expect(await screen.findByText("You’re not in that space anymore. Choose another one.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Space"), { target: { value: "s1" } });
  expect(screen.getByRole("button", { name: "Send" })).toBeEnabled();
  expect(screen.getByLabelText("Note optional")).toHaveValue("For family");
});

test("text without a link says so", async () => {
  renderShare([null, "just words", null]);
  expect(await screen.findByText("There’s no link in what you shared")).toBeInTheDocument();
  expect(screen.getByLabelText("Link")).toHaveValue("");
});

test("somebody without a space makes one first", async () => {
  renderShare([null, null, null], []);
  await waitFor(() => expect(router.push).toHaveBeenCalledWith("/welcome"));
});
