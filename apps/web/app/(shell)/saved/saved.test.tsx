import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { aLink, aPage, json, spaceApi, together } from "@/test-helpers";
import { SpaceGate } from "../space-gate";
import { Saved, withRemoved } from "./saved";

const router = vi.hoisted(() => ({ replace: vi.fn(), back: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/saved",
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(),
}));
afterEach(() => vi.unstubAllGlobals());

function renderSaved(routes: Parameters<typeof spaceApi>[1]) {
  const api = spaceApi(together, routes);
  render(
    <SpaceGate>
      <Saved />
    </SpaceGate>,
  );
  return api;
}

test("nothing saved explains how", async () => {
  renderSaved({ "GET /spaces/s1/saved": () => json(200, aPage([])) });
  expect(await screen.findByRole("heading", { name: "Nothing saved yet" })).toBeInTheDocument();
  expect(screen.getByText("Links you saved. Ardi has a separate list")).toBeInTheDocument();
});

test("a link taken off the list stays until the page is left, and can be put back", async () => {
  const api = renderSaved({
    "GET /spaces/s1/saved": () => json(200, aPage([aLink({ saved: true })])),
    "DELETE /spaces/s1/links/l1/saved": () => json(200, aLink()),
    "PUT /spaces/s1/links/l1/saved": () => json(200, aLink({ saved: true })),
  });
  fireEvent.click(await screen.findByRole("button", { name: "Remove Kyoto by train from saved" }));
  await waitFor(() => expect(api.calls("DELETE /spaces/s1/links/l1/saved")).toHaveLength(1));
  fireEvent.click(screen.getByRole("button", { name: "Save Kyoto by train again" }));
  await waitFor(() => expect(api.calls("PUT /spaces/s1/links/l1/saved")).toHaveLength(1));
  expect(screen.getByRole("button", { name: "Remove Kyoto by train from saved" })).toBeInTheDocument();
});

test("a link that is put back stays while the list does not have it yet", async () => {
  let saved = [aLink({ saved: true })];
  let tag = "a";
  const api = renderSaved({
    "GET /spaces/s1/saved": () => json(200, aPage(saved)),
    "GET /spaces/s1/links?unseen=true": () =>
      new Response(JSON.stringify({ links: [], next: null, unseen: 0 }), { status: 200, headers: { ETag: tag } }),
    "DELETE /spaces/s1/links/l1/saved": () => json(200, aLink()),
    "PUT /spaces/s1/links/l1/saved": () => json(200, aLink({ saved: true })),
  });
  fireEvent.click(await screen.findByRole("button", { name: "Remove Kyoto by train from saved" }));
  await waitFor(() => expect(api.calls("DELETE /spaces/s1/links/l1/saved")).toHaveLength(1));
  saved = [];
  tag = "b";
  fireEvent(window, new Event("online"));
  await waitFor(() => expect(api.calls("GET /spaces/s1/saved").length).toBeGreaterThan(1));
  fireEvent.click(await screen.findByRole("button", { name: "Save Kyoto by train again" }));
  await waitFor(() => expect(api.calls("PUT /spaces/s1/links/l1/saved")).toHaveLength(1));
  expect(screen.getByRole("button", { name: "Remove Kyoto by train from saved" })).toBeInTheDocument();
});

test("a link that was put back and then unsaved elsewhere goes", async () => {
  let saved = [aLink({ saved: true })];
  const api = renderSaved({
    "GET /spaces/s1/saved": () => json(200, aPage(saved)),
    "DELETE /spaces/s1/links/l1/saved": () => json(200, aLink()),
    "PUT /spaces/s1/links/l1/saved": () => json(200, aLink({ saved: true })),
  });
  fireEvent.click(await screen.findByRole("button", { name: "Remove Kyoto by train from saved" }));
  fireEvent.click(screen.getByRole("button", { name: "Save Kyoto by train again" }));
  await waitFor(() => expect(api.calls("GET /spaces/s1/saved").length).toBeGreaterThan(1));
  await act(async () => {});
  saved = [];
  // A failed check reads everything again with the next one.
  const news = api.routes["GET /spaces/s1/links?unseen=true"];
  api.routes["GET /spaces/s1/links?unseen=true"] = () => json(502, {});
  await act(async () => void window.dispatchEvent(new Event("online")));
  api.routes["GET /spaces/s1/links?unseen=true"] = news;
  await act(async () => void window.dispatchEvent(new Event("online")));
  expect(await screen.findByRole("heading", { name: "Nothing saved yet" })).toBeInTheDocument();
});

test("removed links keep their place", () => {
  const [a, b, c] = ["a", "b", "c"].map((id) => aLink({ id }));
  const ids = (links: { id: string }[]) => links.map((l) => l.id).join("");
  expect(ids(withRemoved([a, c], [{ link: b, after: "a", off: true }]))).toBe("abc");
  expect(ids(withRemoved([b, c], [{ link: a, after: null, off: true }]))).toBe("abc");
  expect(ids(withRemoved([a, b, c], [{ link: b, after: "a", off: true }]))).toBe("abc");
});
