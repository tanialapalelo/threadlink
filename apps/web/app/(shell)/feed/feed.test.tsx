import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Space } from "@/lib/spaces";
import { readUnsent, unsentKey } from "@/lib/unsent";
import { aLink, aPage, json, maya, spaceApi, together } from "@/test-helpers";
import { SpaceGate } from "../space-gate";
import { Feed } from "./feed";

const nav = vi.hoisted(() => ({ router: { replace: vi.fn(), back: vi.fn() }, query: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/feed",
  useRouter: () => nav.router,
  useSearchParams: () => new URLSearchParams(nav.query),
}));

beforeEach(() => {
  nav.query = "";
  localStorage.clear();
  window.history.replaceState(null, "");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  nav.router.replace.mockReset();
});

function renderFeed(query = "", routes: Parameters<typeof spaceApi>[1] = {}, space: Space = together) {
  nav.query = query;
  const api = spaceApi(space, routes);
  render(
    <SpaceGate>
      <Feed />
    </SpaceGate>,
  );
  return api;
}

const list = "GET /spaces/s1/links";
const send = "POST /spaces/s1/links";

test("a row has the sender, their note, the title and the site, and says it is unseen", async () => {
  renderFeed("", {
    [list]: () => json(200, aPage([aLink({ unseen: true, notes: [{ mine: false, text: "Page 12!" }] })])),
    [`${list}?unseen=true`]: () => json(200, { ...aPage([]), unseen: 1 }),
  });

  const row = await screen.findByRole("link", { name: /Kyoto by train/ });
  expect(row).toHaveAttribute("href", "/feed/l1");
  expect(row).toHaveTextContent("Ardi");
  expect(row).toHaveTextContent("Page 12!");
  expect(row).toHaveTextContent("youtube.com");
  expect(screen.getByRole("img", { name: "Not opened yet" })).toBeInTheDocument();
  expect(await screen.findByRole("link", { name: "Unseen 1" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("You & Ardi");
});

test("an empty feed says what to do", async () => {
  renderFeed("", { [list]: () => json(200, aPage([])) });
  expect(await screen.findByRole("heading", { name: "Nothing here yet" })).toBeInTheDocument();
  expect(screen.getByText("Paste a link below and say why you’re sending it. Ardi sees it here.")).toBeInTheDocument();
});

test("a list that does not load can be tried again", async () => {
  const api = renderFeed("", { [list]: () => json(500, {}) });
  const retry = await screen.findByRole("button", { name: "Try again" });
  api.routes[list] = () => json(200, aPage([aLink()]));
  fireEvent.click(retry);
  expect(await screen.findByText("Kyoto by train")).toBeInTheDocument();
});

test("Show more adds the next page", async () => {
  renderFeed("", {
    [list]: () => json(200, aPage([aLink()], { next: "c 1" })),
    [`${list}?cursor=c%201`]: () => json(200, aPage([aLink(), aLink({ id: "l2", title: "Second" })])),
  });
  fireEvent.click(await screen.findByRole("button", { name: "Show more" }));
  expect(await screen.findByText("Second")).toBeInTheDocument();
  expect(screen.getAllByText("Kyoto by train")).toHaveLength(1);
  expect(screen.queryByRole("button", { name: "Show more" })).not.toBeInTheDocument();
});

async function fillAndSend() {
  fireEvent.click(await screen.findByRole("button", { name: "Paste a link" }));
  const sheet = screen.getByRole("dialog", { name: "Send to Ardi" });
  fireEvent.change(within(sheet).getByLabelText("Link"), { target: { value: "Look: https://example.com/a." } });
  fireEvent.change(within(sheet).getByLabelText("Note for Ardi, optional"), { target: { value: " For you " } });
  fireEvent.change(within(sheet).getByLabelText("Tags"), { target: { value: "travel, food" } });
  fireEvent.click(within(sheet).getByRole("button", { name: "Send" }));
}

test("sending passes the address, note and tags, and closes the sheet", async () => {
  const api = renderFeed("", { [list]: () => json(200, aPage([])), [send]: () => json(201, {}) });
  await fillAndSend();

  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  const body = JSON.parse(String(api.calls(send)[0][1]?.body));
  expect(body).toEqual({ id: expect.any(String), url: "https://example.com/a", note: "For you", tags: ["travel", "food"] });
});

test("a refused link says why, and keeps its ID for the next try", async () => {
  const api = renderFeed("", { [list]: () => json(200, aPage([])), [send]: () => json(400, { error: "bad_tag" }) });
  await fillAndSend();

  expect(await screen.findByRole("alert")).toHaveTextContent("A tag can have 30 characters.");
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(api.calls(send)).toHaveLength(2));
  const [first, second] = api.calls(send).map(([, init]) => JSON.parse(String(init?.body)).id);
  expect(second).toBe(first);
});

test("without a connection the link waits on this device, and is sent when it is back", async () => {
  const api = renderFeed("", {
    [list]: () => json(200, aPage([])),
    [send]: () => Promise.reject(new TypeError("offline")),
  });
  await fillAndSend();

  expect(await screen.findByText("Not sent yet")).toBeInTheDocument();
  expect(readUnsent(unsentKey("u1", "s1"))).toHaveLength(1);

  api.routes[send] = () => json(201, aLink());
  api.routes["PUT /spaces/s1/links/l1/note"] = api.routes["POST /spaces/s1/links/l1/tags"] = () => json(200, aLink());
  act(() => void window.dispatchEvent(new Event("online")));
  await waitFor(() => expect(screen.queryByText("Not sent yet")).not.toBeInTheDocument());
});

test("a link still being sent when the sheet is closed is not lost, and the next sheet stays", async () => {
  let answer: (res: Response) => void = () => {};
  renderFeed("", {
    [list]: () => json(200, aPage([])),
    [send]: () => new Promise<Response>((done) => (answer = done)),
  });
  await fillAndSend();
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: "Paste a link" }));

  await act(async () => answer(json(502, {})));
  await waitFor(() => expect(readUnsent(unsentKey("u1", "s1"))).toHaveLength(1));
  await act(() => new Promise((done) => setTimeout(done, 50)));
  expect(screen.getByRole("dialog", { name: "Send to Ardi" })).toBeInTheDocument();
});

test("another address after a lost answer is another link; a new note is added to the same one", async () => {
  const api = renderFeed("", {
    [list]: () => json(200, aPage([])),
    [send]: () => json(502, {}),
    "PUT /spaces/s1/links/l1/note": () => json(200, aLink()),
  });
  await fillAndSend();
  await screen.findByRole("alert");
  const id = (n: number) => JSON.parse(String(api.calls(send)[n][1]?.body)).id;

  fireEvent.change(screen.getByLabelText("Link"), { target: { value: "https://example.com/b" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(api.calls(send)).toHaveLength(2));
  expect(id(1)).not.toBe(id(0));
  await screen.findByRole("alert");

  // The second try had arrived, with the note of then.
  const tags = ["travel", "food"].map((name, i) => ({ id: `t${i}`, name }));
  api.routes[send] = () => json(201, aLink({ mine: true, tags, notes: [{ mine: true, text: "For you" }] }));
  fireEvent.change(screen.getByLabelText("Note for Ardi, optional"), { target: { value: "Better" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(id(2)).toBe(id(1));
  expect(String(api.calls("PUT /spaces/s1/links/l1/note")[0][1]?.body)).toContain("Better");
});

test("a list that fails after news is read again with the next check", async () => {
  let tag = "a";
  const api = renderFeed("", {
    [list]: () => json(200, aPage([aLink()])),
    [`${list}?unseen=true`]: () =>
      new Response(JSON.stringify({ ...aPage([]), unseen: 0 }), { status: 200, headers: { ETag: tag } }),
  });
  await screen.findByText("Kyoto by train");
  api.routes[list] = () => json(502, {});
  tag = "b";
  act(() => void window.dispatchEvent(new Event("online")));
  await waitFor(() => expect(api.calls(list).length).toBeGreaterThan(1));
  await act(async () => {});

  api.routes[list] = () => json(200, aPage([aLink({ id: "l2", title: "Second" })]));
  api.routes[`${list}?unseen=true`] = () => new Response(null, { status: 304 });
  act(() => void window.dispatchEvent(new Event("online")));
  expect(await screen.findByText("Second")).toBeInTheDocument();
});

test("a closed space can only be read", async () => {
  renderFeed("", { [list]: () => json(200, aPage([aLink()])) }, {
    ...together,
    closed: true,
    members: [maya],
    left: { name: "Ardi Wijaya", at: "2026-12-20T12:00:00" },
  });
  expect(await screen.findByText(/^Ardi left on 20 December\./)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "leave this one" })).toHaveAttribute("href", "/space/leave");
  expect(screen.queryByRole("button", { name: "Paste a link" })).not.toBeInTheDocument();
});

test("the tags can be renamed and deleted, with what that means", async () => {
  const api = renderFeed("view=tags", {
    "GET /spaces/s1/tags": () => json(200, { tags: [{ id: "t1", name: "travel", links: 3 }] }),
    "PATCH /spaces/s1/tags/t1": () => json(409, { error: "tag_exists" }),
    "DELETE /spaces/s1/tags/t1": () => new Response(null, { status: 204 }),
  });
  expect(await screen.findByRole("link", { name: /^travel ?3 links$/ })).toHaveAttribute("href", "/feed?tag=t1");
  fireEvent.click(await screen.findByRole("button", { name: "Edit" }));

  const field = screen.getByLabelText("Name of the tag travel");
  fireEvent.change(field, { target: { value: "Food" } });
  fireEvent.blur(field);
  expect(await screen.findByRole("alert")).toHaveTextContent("You already have a tag called Food");

  fireEvent.click(screen.getByRole("button", { name: "Delete travel" }));
  expect(screen.getByRole("dialog")).toHaveTextContent("3 links lose this tag. The links stay.");
  fireEvent.click(screen.getByRole("button", { name: "Delete tag" }));
  await waitFor(() => expect(api.calls("DELETE /spaces/s1/tags/t1")).toHaveLength(1));
});

test("a search marks the words, counts, and offers what the filters hide", async () => {
  const api = renderFeed("view=search&q=train&from=me", {
    [`${list}?q=train&from=me&count=true`]: () => json(200, aPage([], { total: 0, total_anywhere: 2 })),
  });
  expect(await screen.findByRole("heading", { name: "No links from you match “train”" })).toBeInTheDocument();
  expect(screen.getByText("2 other links in your space do.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Show all 2" }));
  expect(nav.router.replace).toHaveBeenCalledWith("/feed?q=train&view=search", { scroll: false });
  expect(api.calls(`${list}?q=train&from=me&count=true`)).toHaveLength(1);
});

test("a long pasted title searches with its first ten words", async () => {
  const words = "a b c d e f g h i j".split(" ");
  const api = renderFeed(`view=search&q=${[...words, "k", "l"].join("+")}`, {
    [`${list}?q=${words.join("+")}&count=true`]: () => json(200, aPage([aLink()], { total: 1, total_anywhere: 1 })),
  });
  expect(await screen.findByText(/Kyoto/)).toBeInTheDocument();
  expect(api.calls(`${list}?q=${words.join("+")}&count=true`)).toHaveLength(1);
});

test("typing searches after a pause", async () => {
  renderFeed("view=search");
  const input = await screen.findByRole("searchbox", { name: "Search" });
  fireEvent.change(input, { target: { value: "ky" } });
  fireEvent.change(input, { target: { value: "kyoto" } });
  await waitFor(() => expect(nav.router.replace).toHaveBeenCalledWith("/feed?q=kyoto&view=search", { scroll: false }));
  expect(nav.router.replace).toHaveBeenCalledTimes(1);
});
