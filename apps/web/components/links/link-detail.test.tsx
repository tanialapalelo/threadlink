import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Space } from "@/lib/spaces";
import { aLink, aNote, asMember, json, renderInSpace, spaceApi, together } from "@/test-helpers";
import { LinkDetail } from "./link-detail";

const nav = vi.hoisted(() => ({ router: { replace: vi.fn(), back: vi.fn() } }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ linkId: "l1" }),
  useRouter: () => nav.router,
  useSearchParams: () => new URLSearchParams("view=unread"),
}));

beforeEach(() => window.history.replaceState(null, ""));
afterEach(() => {
  vi.unstubAllGlobals();
  nav.router.replace.mockReset();
});

const at = "/spaces/s1/links/l1";
const empty = () => new Response(null, { status: 204 });
const mine = aNote({ id: "n2", mine: true, author: { id: "u1", name: "Maya Putri" }, text: "Yes!" });

function renderDetail(link = aLink(), routes: Parameters<typeof spaceApi>[1] = {}, space: Space = together) {
  const api = spaceApi(space, { [`GET ${at}`]: () => json(200, link), ...routes });
  renderInSpace(<LinkDetail />);
  return api;
}

test("opening a link marks it as seen, and opens the site without telling it where from", async () => {
  const api = renderDetail(aLink({ unseen: true }), { [`PUT ${at}/seen`]: empty });
  expect(await screen.findByRole("heading", { name: "Kyoto by train" })).toBeInTheDocument();
  const open = screen.getByRole("link", { name: "Open in YouTube" });
  expect(open).toHaveAttribute("href", "https://www.youtube.com/watch?v=1");
  expect(open).toHaveAttribute("rel", "noopener noreferrer");
  expect(screen.getByRole("link", { name: "Close this link" })).toHaveAttribute("href", "/spaces/s1?view=unread");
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
  expect(screen.getByRole("link", { name: "See all links" })).toHaveAttribute("href", "/spaces/s1");
});

test("Save turns into Saved, and back when it failed", async () => {
  renderDetail(aLink(), { [`PUT ${at}/saved`]: () => json(500, {}) });
  fireEvent.click(await screen.findByRole("button", { name: "Save" }));
  expect(screen.getByRole("button", { name: "Saved" })).toHaveAttribute("aria-pressed", "true");
  expect(await screen.findByRole("alert")).toHaveTextContent("That didn’t work. Try again.");
  expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
});

test("says who has seen it", async () => {
  renderDetail(aLink({ mine: true, seen_by: [{ id: "u2", name: "Ardi Wijaya" }] }));
  expect(await screen.findByText(/^Seen by/)).toHaveTextContent("Seen byArdi Wijaya");
});

test("a reply is sent once, also when the first answer was lost", async () => {
  const api = renderDetail(aLink({ notes: [aNote()] }), { [`POST ${at}/notes`]: () => json(502, {}) });
  const field = await screen.findByLabelText("Reply to Weekend plans");
  expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  fireEvent.change(field, { target: { value: "Yes!" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect(field).toHaveValue("Yes!");

  api.routes[`POST ${at}/notes`] = () => json(200, aLink({ notes: [aNote(), mine] }));
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(field).toHaveValue(""));
  const ids = api.calls(`POST ${at}/notes`).map(([, init]) => JSON.parse(String(init?.body)).id);
  expect(ids[0]).toBe(ids[1]);
});

test("a new note after a try that did arrive does not replace it", async () => {
  const api = renderDetail(aLink(), { [`POST ${at}/notes`]: () => json(502, {}) });
  const field = await screen.findByLabelText("Reply to Weekend plans");
  fireEvent.change(field, { target: { value: "Yes!" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await screen.findByRole("alert");
  const id = JSON.parse(String(api.calls(`POST ${at}/notes`)[0][1]?.body)).id;

  // The next check finds it, and so does the panel.
  api.routes[`GET ${at}`] = () => json(200, aLink({ notes: [{ ...mine, id }] }));
  api.routes["GET /spaces/s1/links?unseen=true"] = () => json(502, {});
  await act(async () => void window.dispatchEvent(new Event("online")));
  api.routes["GET /spaces/s1/links?unseen=true"] = () => json(200, { links: [], next: null, unseen: 0 });
  await act(async () => void window.dispatchEvent(new Event("online")));
  expect(await screen.findByText("Yes!", { selector: "p" })).toBeInTheDocument();

  api.routes[`POST ${at}/notes`] = () => json(200, aLink({ notes: [{ ...mine, id }, aNote({ id: "n3", text: "Another" })] }));
  fireEvent.change(field, { target: { value: "Another" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(field).toHaveValue(""));
  expect(JSON.parse(String(api.calls(`POST ${at}/notes`)[1][1]?.body)).id).not.toBe(id);
  expect(api.calls(`PATCH ${at}/notes/${id}`)).toHaveLength(0);
});

test("your own note can be changed, and somebody else’s only deleted by the owner", async () => {
  const link = aLink({ notes: [aNote(), mine] });
  const api = renderDetail(link, {
    [`PATCH ${at}/notes/n2`]: () => json(200, link),
    [`DELETE ${at}/notes/n1`]: () => json(200, aLink({ notes: [mine] })),
  });
  const notes = await screen.findByRole("region", { name: "Notes" });
  expect(notes).toHaveTextContent(/Page 12!.*Yes!/);
  expect(within(notes).getAllByRole("button", { name: "Edit" })).toHaveLength(1);
  fireEvent.click(within(notes).getByRole("button", { name: "Edit" }));
  fireEvent.change(screen.getByLabelText("Your note"), { target: { value: "Better" } });
  fireEvent.click(within(notes).getByRole("button", { name: "Save" }));
  await waitFor(() => expect(String(api.calls(`PATCH ${at}/notes/n2`)[0]?.[1]?.body)).toContain("Better"));

  fireEvent.click(await within(notes).findByRole("button", { name: "Delete the note by Ardi" }));
  expect(api.calls(`DELETE ${at}/notes/n1`)).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "Delete note" }));
  await waitFor(() => expect(api.calls(`DELETE ${at}/notes/n1`)).toHaveLength(1));
  await waitFor(() => expect(notes).toHaveFocus());
});

test("tags are added and removed in place", async () => {
  const travel = { id: "t1", name: "travel" };
  const api = renderDetail(aLink({ tags: [travel] }), {
    [`POST ${at}/tags`]: () => json(200, aLink({ tags: [travel, { id: "t2", name: "food" }] })),
    [`DELETE ${at}/tags/t1`]: () => json(200, aLink()),
  });
  expect(await screen.findByRole("link", { name: "travel" })).toHaveAttribute("href", "/spaces/s1?tag=t1");
  fireEvent.click(screen.getByRole("button", { name: "Edit tags" }));
  fireEvent.change(screen.getByLabelText("Tag name"), { target: { value: "food" } });
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  await waitFor(() => expect(api.calls(`POST ${at}/tags`)).toHaveLength(1));
  fireEvent.click(await screen.findByRole("button", { name: "Remove the tag travel" }));
  await waitFor(() => expect(api.calls(`DELETE ${at}/tags/t1`)).toHaveLength(1));
});

test("the sender deletes a link after a question", async () => {
  const api = renderDetail(aLink({ mine: true }), { [`DELETE ${at}`]: empty }, asMember);
  fireEvent.click(await screen.findByRole("button", { name: "Delete this link" }));
  expect(screen.getByRole("button", { name: "Keep it" })).toHaveFocus();
  expect(api.calls(`DELETE ${at}`)).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "Delete link" }));
  await waitFor(() => expect(nav.router.replace).toHaveBeenCalledWith("/spaces/s1?view=unread", { scroll: false }));
});

test("a member cannot delete what somebody else sent or wrote", async () => {
  renderDetail(aLink({ notes: [aNote()] }), {}, asMember);
  await screen.findByRole("heading", { name: "Kyoto by train" });
  expect(screen.queryByRole("button", { name: /Delete/ })).not.toBeInTheDocument();
});
