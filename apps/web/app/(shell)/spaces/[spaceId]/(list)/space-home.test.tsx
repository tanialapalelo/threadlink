import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Space } from "@/lib/spaces";
import { readUnsent, unsentKey } from "@/lib/unsent";
import { aLink, aNote, aPage, json, maya, renderInSpace, spaceApi, together } from "@/test-helpers";
import { SpaceHome } from "./space-home";

const nav = vi.hoisted(() => ({ router: { replace: vi.fn(), back: vi.fn(), push: vi.fn() }, query: "" }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ spaceId: "s1" }),
  usePathname: () => "/spaces/s1",
  useRouter: () => nav.router,
  useSearchParams: () => new URLSearchParams(nav.query),
}));

beforeEach(() => {
  nav.query = "";
  localStorage.clear();
  window.history.replaceState(null, "");
});
afterEach(() => {
  vi.unstubAllGlobals();
  nav.router.replace.mockReset();
});

function renderHome(query = "", routes: Parameters<typeof spaceApi>[1] = {}, space: Space = together) {
  nav.query = query;
  const api = spaceApi(space, routes);
  renderInSpace(<SpaceHome>{null}</SpaceHome>);
  return api;
}

const list = "GET /spaces/s1/links";
const send = "POST /spaces/s1/links";

test("a card has the title, the site, the note, who sent it, and says it is unread", async () => {
  const link = aLink({ unseen: true, notes: [aNote()], note_count: 3 });
  renderHome("", {
    [list]: () => json(200, aPage([link])),
    [`${list}?unseen=true`]: () => json(200, { ...aPage([]), unseen: 1 }),
  });
  expect(await screen.findByRole("link", { name: "Kyoto by train" })).toHaveAttribute("href", "/spaces/s1/links/l1");
  const card = within(screen.getByRole("list", { name: "Links" })).getByRole("listitem");
  expect(card).toHaveTextContent("youtube.com");
  expect(card).toHaveTextContent("Ardi Wijaya: Page 12!");
  expect(card).toHaveTextContent("2 more notes");
  expect(within(card).getByRole("img", { name: "Not opened yet" })).toBeInTheDocument();
  expect(await screen.findByRole("link", { name: "Unread 1" })).toHaveAttribute("href", "/spaces/s1?view=unread");
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Weekend plans");
});

test("the filters go into the address and to the API, together with who sent it", async () => {
  const api = renderHome("from=u2&type=video", {
    [`${list}?type=video&from=u2`]: () => json(200, aPage([aLink()])),
    "GET /spaces/s1/tags": () => json(200, { tags: [{ id: "t1", name: "travel", links: 3 }] }),
  });
  await screen.findByRole("link", { name: "Kyoto by train" });
  expect(api.calls(`${list}?type=video&from=u2`)).toHaveLength(1);
  expect(screen.getByRole("link", { name: "Videos" })).toHaveAttribute("aria-current", "true");
  expect(await screen.findByRole("link", { name: "travel" })).toHaveAttribute("href", "/spaces/s1?tag=t1&from=u2");
  fireEvent.change(screen.getByLabelText("Who sent it"), { target: { value: "" } });
  expect(nav.router.replace).toHaveBeenCalledWith("/spaces/s1?type=video", { scroll: false });
});

test("rows show the same links, and the choice stays", async () => {
  renderHome("", { [list]: () => json(200, aPage([aLink({ tags: [{ id: "t1", name: "travel" }] })])) });
  await screen.findByRole("link", { name: "Kyoto by train" });
  fireEvent.click(screen.getByRole("button", { name: "Rows" }));
  expect(screen.getByRole("link", { name: "Kyoto by train" })).toBeInTheDocument();
  expect(within(screen.getByRole("list", { name: "Links" })).getByRole("listitem")).toHaveTextContent("travel");
  expect(localStorage.getItem("threadlink.list-view")).toBe("rows");
});

test("an empty space has the form for the first link", async () => {
  const api = renderHome("", { [list]: () => json(200, aPage([])), [send]: () => json(201, {}) });
  expect(await screen.findByRole("heading", { name: "Send the first link" })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Link"), { target: { value: "example.com/a" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(api.calls(send)).toHaveLength(1));
  expect(screen.queryByRole("heading", { name: /^Invite people/ })).not.toBeInTheDocument();
});

test("what somebody writes stays when the first link of somebody else arrives", async () => {
  let tag = "a";
  const api = renderHome("", {
    [list]: () => json(200, aPage([])),
    [`${list}?unseen=true`]: () =>
      new Response(JSON.stringify({ ...aPage([]), unseen: 0 }), { status: 200, headers: { ETag: tag } }),
  });
  fireEvent.change(await screen.findByLabelText("Link"), { target: { value: "example.com/a" } });
  fireEvent.input(screen.getByLabelText("Note optional"), { target: { value: "Mine" } });
  api.routes[list] = () => json(200, aPage([aLink()]));
  tag = "b";
  act(() => void window.dispatchEvent(new Event("online")));
  expect(await screen.findByText("Kyoto by train")).toBeInTheDocument();
  expect(screen.getByLabelText("Note optional")).toHaveValue("Mine");
});

test("the filter on somebody who left can be taken off", async () => {
  renderHome("from=gone", { [`${list}?from=gone`]: () => json(200, aPage([])) }, { ...together, members: [maya] });
  expect(await screen.findByLabelText("Who sent it")).toHaveValue("gone");
  expect(screen.getByRole("option", { name: "From somebody who left" })).toBeInTheDocument();
});

test("somebody alone is asked to invite, with the link at hand", async () => {
  const writeText = vi.fn(async () => {});
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText }, maxTouchPoints: 0 });
  const alone = { ...together, members: [maya], invite: { code: "K7QF29XM", expires_at: "2027-01-03T12:00:00Z" } };
  renderHome("", { [list]: () => json(200, aPage([])) }, alone);
  expect(await screen.findByRole("heading", { name: "Invite people to Weekend plans" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/join/K7QF29XM`));
  expect(await screen.findByText("Link copied")).toBeInTheDocument();
});

test("the latest notes are beside the links", async () => {
  renderHome("", {
    [list]: () => json(200, aPage([aLink()])),
    "GET /spaces/s1/notes": () => json(200, { notes: [{ ...aNote(), link: aLink() }] }),
  });
  expect(await screen.findByRole("heading", { name: "Latest notes" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Ardi Page 12!/ })).toHaveAttribute("href", "/spaces/s1/links/l1");
});

test("a list that does not load can be tried again", async () => {
  const api = renderHome("", { [list]: () => json(500, {}) });
  const retry = await screen.findByRole("button", { name: "Try again" });
  api.routes[list] = () => json(200, aPage([aLink()]));
  fireEvent.click(retry);
  expect(await screen.findByText("Kyoto by train")).toBeInTheDocument();
});

test("Show more adds the next page", async () => {
  renderHome("", {
    [list]: () => json(200, aPage([aLink()], { next: "c 1" })),
    [`${list}?cursor=c%201`]: () => json(200, aPage([aLink(), aLink({ id: "l2", title: "Second" })])),
  });
  fireEvent.click(await screen.findByRole("button", { name: "Show more" }));
  expect(await screen.findByText("Second")).toBeInTheDocument();
  expect(screen.getAllByText("Kyoto by train")).toHaveLength(1);
  expect(screen.queryByRole("button", { name: "Show more" })).not.toBeInTheDocument();
});

async function fillAndSend() {
  fireEvent.click(await screen.findByRole("button", { name: "Add link" }));
  const sheet = screen.getByRole("dialog", { name: "Add a link to Weekend plans" });
  fireEvent.change(within(sheet).getByLabelText("Link"), { target: { value: "Look: https://example.com/a." } });
  fireEvent.change(within(sheet).getByLabelText("Note optional"), { target: { value: " For you " } });
  fireEvent.change(within(sheet).getByLabelText("Tags"), { target: { value: "travel, food" } });
  fireEvent.click(within(sheet).getByRole("button", { name: "Send" }));
}

test("sending passes the address, note and tags, and closes the sheet", async () => {
  const api = renderHome("", { [list]: () => json(200, aPage([aLink()])), [send]: () => json(201, {}) });
  await fillAndSend();
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  const body = JSON.parse(String(api.calls(send)[0][1]?.body));
  expect(body).toEqual({ id: expect.any(String), url: "https://example.com/a", note: "For you", tags: ["travel", "food"] });
});

test("a refused link says why, and keeps its ID for the next try", async () => {
  const api = renderHome("", { [list]: () => json(200, aPage([aLink()])), [send]: () => json(400, { error: "bad_tag" }) });
  await fillAndSend();
  expect(await screen.findByRole("alert")).toHaveTextContent("A tag can have 30 characters.");
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(api.calls(send)).toHaveLength(2));
  const [first, second] = api.calls(send).map(([, init]) => JSON.parse(String(init?.body)).id);
  expect(second).toBe(first);
});

test("without a connection the link waits on this device, and is sent when it is back", async () => {
  const api = renderHome("", {
    [list]: () => json(200, aPage([aLink()])),
    [send]: () => Promise.reject(new TypeError("offline")),
  });
  await fillAndSend();
  expect(await screen.findByText(/^Not sent yet/)).toBeInTheDocument();
  expect(readUnsent(unsentKey("u1", "s1"))).toHaveLength(1);

  api.routes[send] = () => json(201, aLink());
  api.routes["POST /spaces/s1/links/l1/notes"] = api.routes["POST /spaces/s1/links/l1/tags"] = () => json(200, aLink());
  act(() => void window.dispatchEvent(new Event("online")));
  await waitFor(() => expect(screen.queryByText(/^Not sent yet/)).not.toBeInTheDocument());
});

test("a link still being sent when the sheet is closed is not lost, and the next sheet stays", async () => {
  let answer: (res: Response) => void = () => {};
  renderHome("", {
    [list]: () => json(200, aPage([aLink()])),
    [send]: () => new Promise<Response>((done) => (answer = done)),
  });
  await fillAndSend();
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: "Add link" }));

  await act(async () => answer(json(502, {})));
  await waitFor(() => expect(readUnsent(unsentKey("u1", "s1"))).toHaveLength(1));
  await act(() => new Promise((done) => setTimeout(done, 50)));
  expect(screen.getByRole("dialog")).toBeInTheDocument();
});

test("another address after a lost answer is another link; a new note takes the place of the one that arrived", async () => {
  const api = renderHome("", {
    [list]: () => json(200, aPage([aLink()])),
    [send]: () => json(502, {}),
    "PATCH /spaces/s1/links/l1/notes/n1": () => json(200, aLink()),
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
  api.routes[send] = () => json(201, aLink({ mine: true, tags, notes: [aNote({ mine: true, text: "For you" })] }));
  fireEvent.change(screen.getByLabelText("Note optional"), { target: { value: "Better" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(id(2)).toBe(id(1));
  expect(String(api.calls("PATCH /spaces/s1/links/l1/notes/n1")[0][1]?.body)).toContain("Better");
});

test("a list that fails after news is read again with the next check", async () => {
  let tag = "a";
  const api = renderHome("", {
    [list]: () => json(200, aPage([aLink()])),
    [`${list}?unseen=true`]: () =>
      new Response(JSON.stringify({ ...aPage([]), unseen: 0 }), { status: 200, headers: { ETag: tag } }),
  });
  await screen.findByText("Kyoto by train");
  api.routes[list] = () => json(502, {});
  tag = "b";
  act(() => void window.dispatchEvent(new Event("online")));
  await waitFor(() => expect(api.calls(list).length).toBeGreaterThan(1));
  expect(await screen.findByText("Couldn’t check for new links")).toBeInTheDocument();

  api.routes[list] = () => json(200, aPage([aLink({ id: "l2", title: "Second" })]));
  api.routes[`${list}?unseen=true`] = () => new Response(null, { status: 304 });
  act(() => void window.dispatchEvent(new Event("online")));
  expect(await screen.findByText("Second")).toBeInTheDocument();
});

test("somebody who was removed while the page is open sees that", async () => {
  const api = renderHome("", { [list]: () => json(200, aPage([aLink()])) });
  await screen.findByText("Kyoto by train");
  api.routes[`${list}?unseen=true`] = () => json(404, { error: "not_found" });
  act(() => void window.dispatchEvent(new Event("online")));
  expect(await screen.findByRole("heading", { name: "You’re not in this space" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Go to your spaces" })).toHaveAttribute("href", "/spaces");
});

test("a search marks the words, counts, and offers what the filters hide", async () => {
  renderHome("q=train&from=u1", {
    [`${list}?q=train&from=u1&count=true`]: () => json(200, aPage([], { total: 0, total_anywhere: 2 })),
  });
  expect(await screen.findByRole("heading", { name: "Nothing here matches “train”" })).toBeInTheDocument();
  expect(screen.getByText("2 other links in this space do.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Show all 2" }));
  expect(nav.router.replace).toHaveBeenCalledWith("/spaces/s1?q=train", { scroll: false });
});

test("a long pasted title searches with its first ten words", async () => {
  const words = "a b c d e f g h i j".split(" ");
  const address = `${list}?q=${words.join("+")}&count=true`;
  const api = renderHome(`q=${[...words, "k", "l"].join("+")}`, {
    [address]: () => json(200, aPage([aLink()], { total: 1, total_anywhere: 1 })),
  });
  expect(await screen.findByText("1 link")).toBeInTheDocument();
  expect(api.calls(address)).toHaveLength(1);
});

test("typing searches once, after a pause, and keeps the filters", async () => {
  renderHome("type=video");
  const input = await screen.findByRole("searchbox", { name: "Search Weekend plans" });
  fireEvent.change(input, { target: { value: "ky" } });
  fireEvent.change(input, { target: { value: "kyoto" } });
  await waitFor(() => expect(nav.router.replace).toHaveBeenCalledWith("/spaces/s1?q=kyoto&type=video", { scroll: false }));
  expect(nav.router.replace).toHaveBeenCalledTimes(1);
});
