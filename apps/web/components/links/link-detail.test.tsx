import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { SpaceGate } from "@/app/(shell)/space-gate";
import type { Space } from "@/lib/spaces";
import { aLink, json, maya, spaceApi, together } from "@/test-helpers";
import { LinkDetail } from "./link-detail";

const nav = vi.hoisted(() => ({ router: { replace: vi.fn(), back: vi.fn() } }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ linkId: "l1" }),
  useRouter: () => nav.router,
  useSearchParams: () => new URLSearchParams("view=unseen"),
}));

beforeEach(() => window.history.replaceState(null, ""));
afterEach(() => {
  vi.unstubAllGlobals();
  nav.router.replace.mockReset();
});

const at = "/spaces/s1/links/l1";
const empty = () => new Response(null, { status: 204 });

function renderDetail(link = aLink(), routes: Parameters<typeof spaceApi>[1] = {}, space: Space = together) {
  const api = spaceApi(space, { [`GET ${at}`]: () => json(200, link), ...routes });
  render(
    <SpaceGate>
      <LinkDetail list="/feed" />
    </SpaceGate>,
  );
  return api;
}

test("opening a link marks it as seen, and opens the site without telling it where from", async () => {
  const api = renderDetail(aLink({ unseen: true }), { [`PUT ${at}/seen`]: empty });
  expect(await screen.findByRole("heading", { name: "Kyoto by train" })).toBeInTheDocument();
  const open = screen.getByRole("link", { name: "Open in YouTube" });
  expect(open).toHaveAttribute("href", "https://www.youtube.com/watch?v=1");
  expect(open).toHaveAttribute("rel", "noopener noreferrer");
  await waitFor(() => expect(api.calls(`PUT ${at}/seen`)).toHaveLength(1));
});

test("an address that is not for the web gets no link", async () => {
  renderDetail(aLink({ url: "javascript:alert(1)" }));
  await screen.findByRole("heading", { name: "Kyoto by train" });
  expect(screen.queryByRole("link", { name: /^Open/ })).not.toBeInTheDocument();
});

test("a link that is gone says so", async () => {
  renderDetail(aLink(), { [`GET ${at}`]: () => json(404, { error: "not_found" }) });
  expect(await screen.findByRole("heading", { name: "This link isn’t here anymore" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Go to the feed" })).toHaveAttribute("href", "/feed");
});

test("Save turns into Saved, and back when it failed", async () => {
  renderDetail(aLink(), { [`PUT ${at}/saved`]: () => json(500, {}) });
  fireEvent.click(await screen.findByRole("button", { name: "Save" }));
  expect(screen.getByRole("button", { name: "Saved" })).toHaveAttribute("aria-pressed", "true");
  expect(await screen.findByRole("alert")).toHaveTextContent("That didn’t work. Try again.");
  expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
});

test("the sender’s note comes first, and your own can be written and emptied", async () => {
  const theirs = { mine: false, text: "Page 12!" };
  const written = aLink({ notes: [theirs, { mine: true, text: "Yes!" }] });
  const api = renderDetail(aLink({ notes: [theirs] }), {
    [`PUT ${at}/note`]: () => json(200, written),
    [`DELETE ${at}/note`]: () => json(200, aLink({ notes: [theirs] })),
  });
  fireEvent.click(await screen.findByRole("button", { name: "Add your note" }));
  fireEvent.change(screen.getByLabelText("Add your note"), { target: { value: "Yes!" } });
  api.routes[`GET ${at}`] = () => json(200, written);
  fireEvent.submit(screen.getByLabelText("Add your note").closest("form")!);

  expect(await screen.findByRole("button", { name: "Edit" })).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "Notes" })).toHaveTextContent(/Page 12!.*Yes!/);

  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  fireEvent.change(screen.getByLabelText("Add your note"), { target: { value: " " } });
  fireEvent.submit(screen.getByLabelText("Add your note").closest("form")!);
  await waitFor(() => expect(api.calls(`DELETE ${at}/note`)).toHaveLength(1));
});

test("tags are added and removed in place", async () => {
  const travel = { id: "t1", name: "travel" };
  const api = renderDetail(aLink({ tags: [travel] }), {
    [`POST ${at}/tags`]: () => json(200, aLink({ tags: [travel, { id: "t2", name: "food" }] })),
    [`DELETE ${at}/tags/t1`]: () => json(200, aLink()),
  });
  expect(await screen.findByRole("link", { name: "travel" })).toHaveAttribute("href", "/feed?tag=t1");
  fireEvent.click(screen.getByRole("button", { name: "Edit tags" }));
  fireEvent.change(screen.getByLabelText("Add a tag"), { target: { value: "food" } });
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  await waitFor(() => expect(api.calls(`POST ${at}/tags`)).toHaveLength(1));
  fireEvent.click(await screen.findByRole("button", { name: "Remove the tag travel" }));
  await waitFor(() => expect(api.calls(`DELETE ${at}/tags/t1`)).toHaveLength(1));
});

test("only the sender can delete, after a question", async () => {
  const api = renderDetail(aLink({ mine: true }), { [`DELETE ${at}`]: empty });
  fireEvent.click(await screen.findByRole("button", { name: "Delete this link" }));
  expect(screen.getByRole("button", { name: "Keep it" })).toHaveFocus();
  expect(api.calls(`DELETE ${at}`)).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "Delete link" }));
  await waitFor(() => expect(nav.router.replace).toHaveBeenCalledWith("/feed?view=unseen", { scroll: false }));
});

test("the other person’s link has no delete", async () => {
  renderDetail();
  await screen.findByRole("heading", { name: "Kyoto by train" });
  expect(screen.queryByRole("button", { name: "Delete this link" })).not.toBeInTheDocument();
});

test("in a closed space nothing can be written, only your own note deleted", async () => {
  const api = renderDetail(
    aLink({ unseen: true, notes: [{ mine: true, text: "Mine" }] }),
    { [`DELETE ${at}/note`]: () => json(200, aLink()) },
    { ...together, closed: true, members: [maya], left: { name: "Ardi", at: "2026-12-20T12:00:00" } },
  );
  fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
  await waitFor(() => expect(api.calls(`DELETE ${at}/note`)).toHaveLength(1));
  expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Add tag" })).not.toBeInTheDocument();
  expect(api.calls(`PUT ${at}/seen`)).toHaveLength(0);
});
