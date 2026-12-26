import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { fakeApi, json } from "@/test-helpers";
import { Pair } from "./pair";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-23T12:00:00"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const you = { name: "Maya Putri", you: true, joined_at: "2026-11-03T12:00:00" };
const ardi = { name: "Ardi Wijaya", you: false, joined_at: "2026-11-04T12:00:00" };
const code = { code: "K7QF29", expires_at: "2026-12-30T12:00:00" };

type Space = {
  id: string;
  name: string | null;
  closed: boolean;
  members: (typeof you)[];
  invite: typeof code | null;
};
const alone: Space = { id: "s1", name: null, closed: false, members: [you], invite: code };
const together: Space = { ...alone, members: [you, ardi], invite: null };

function withSpace(space: Space) {
  return fakeApi({
    "GET /me": () => json(200, { name: "Maya Putri", space_id: "s1" }),
    "GET /spaces/s1": () => json(200, space),
  });
}

async function renderPair(space: Space) {
  const api = withSpace(space);
  render(<Pair />);
  await screen.findByText("Space name");
  return api;
}

test("shows both people with their initial, colour and join date", async () => {
  await renderPair(together);

  expect(screen.getByText("You")).toBeInTheDocument();
  expect(screen.getByText("Ardi")).toBeInTheDocument();
  expect(screen.getByText("Since 3 November")).toBeInTheDocument();
  expect(screen.getByText("Since 4 November")).toBeInTheDocument();
  expect(screen.getByText("M")).toHaveClass("border-person-first");
  expect(screen.getByText("A")).toHaveClass("border-person-second");
  expect(screen.queryByText("Nobody here yet")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Make a new code" })).not.toBeInTheDocument();
});

test("joining today says so", async () => {
  await renderPair({ ...alone, members: [{ ...you, joined_at: "2026-12-23T08:00:00" }] });

  expect(screen.getByText("Since today")).toBeInTheDocument();
});

test("alone: nobody here yet, with the invite", async () => {
  await renderPair(alone);

  expect(screen.getByText("Nobody here yet")).toBeInTheDocument();
  expect(screen.getByText("Send them the invite below")).toBeInTheDocument();
  expect(screen.getByText("K7Q F29")).toBeInTheDocument();
  expect(screen.getByText("Works until 30 December.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Copy link" })).toBeInTheDocument();
});

test("an expired invite shows only Make a new code", async () => {
  await renderPair({ ...alone, invite: null });

  expect(screen.getByRole("button", { name: "Make a new code" })).toBeInTheDocument();
  expect(screen.queryByText(/Works until/)).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Copy link" })).not.toBeInTheDocument();
});

test("Make a new code replaces it and says the old one is gone", async () => {
  const api = await renderPair(alone);
  api.routes["POST /spaces/s1/invite"] = () => json(200, { ...alone, invite: { ...code, code: "ABC234" } });

  fireEvent.click(screen.getByRole("button", { name: "Make a new code" }));

  expect(await screen.findByText("ABC 234")).toBeInTheDocument();
  expect(screen.getByText("The old code no longer works")).toHaveAttribute("role", "status");
  expect(screen.queryByText("K7Q F29")).not.toBeInTheDocument();
});

test("someone joining meanwhile shows them instead of a new code", async () => {
  const api = await renderPair(alone);
  api.routes["POST /spaces/s1/invite"] = () => json(409, { error: "space_full" });
  api.routes["GET /spaces/s1"] = () => json(200, together);

  fireEvent.click(screen.getByRole("button", { name: "Make a new code" }));

  expect(await screen.findByText("Ardi")).toBeInTheDocument();
});

test.each([
  ["alone, without a name", alone, "Your space"],
  ["two people, without a name", together, "You & Ardi"],
  ["with a name", { ...together, name: "Weekend plans" }, "Weekend plans"],
])("%s is called %s", async (_, space, name) => {
  await renderPair(space);

  expect(screen.getByText(name)).toBeInTheDocument();
});

test("Rename edits in place and saves", async () => {
  const api = await renderPair({ ...together, name: "Old" });
  api.routes["PATCH /spaces/s1"] = () => json(200, { ...together, name: "New" });

  fireEvent.click(screen.getByRole("button", { name: "Rename" }));
  expect(screen.getByLabelText("Space name")).toHaveValue("Old");
  fireEvent.change(screen.getByLabelText("Space name"), { target: { value: "New" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByText("New")).toBeInTheDocument();
  expect(JSON.parse(String(api.calls("PATCH /spaces/s1")[0][1]?.body))).toEqual({ name: "New" });
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
});

test("an empty name falls back to the default", async () => {
  const api = await renderPair({ ...together, name: "Old" });
  api.routes["PATCH /spaces/s1"] = () => json(200, together);

  fireEvent.click(screen.getByRole("button", { name: "Rename" }));
  fireEvent.change(screen.getByLabelText("Space name"), { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByText("You & Ardi")).toBeInTheDocument();
});

test("Cancel leaves the name as it was", async () => {
  const api = await renderPair({ ...together, name: "Old" });

  fireEvent.click(screen.getByRole("button", { name: "Rename" }));
  fireEvent.change(screen.getByLabelText("Space name"), { target: { value: "New" } });
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

  expect(screen.getByText("Old")).toBeInTheDocument();
  expect(api.calls("PATCH /spaces/s1")).toHaveLength(0);
});

test("a failed rename keeps the text and says so", async () => {
  const api = await renderPair(together);
  api.routes["PATCH /spaces/s1"] = () => json(500, {});

  fireEvent.click(screen.getByRole("button", { name: "Rename" }));
  fireEvent.change(screen.getByLabelText("Space name"), { target: { value: "New" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("That didn’t work. Try again.");
  expect(screen.getByLabelText("Space name")).toHaveValue("New");
});

test("a closed space cannot be renamed or invited to", async () => {
  await renderPair({ ...alone, closed: true, invite: null });

  expect(screen.queryByRole("button", { name: "Rename" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Make a new code" })).not.toBeInTheDocument();
  expect(screen.queryByText("Nobody here yet")).not.toBeInTheDocument();
});

test("a server error shows Try again", async () => {
  const api = withSpace(together);
  api.routes["GET /spaces/s1"] = () => json(500, {});
  render(<Pair />);

  const retry = await screen.findByRole("button", { name: "Try again" });
  api.routes["GET /spaces/s1"] = () => json(200, together);
  fireEvent.click(retry);

  expect(await screen.findByText("Ardi")).toBeInTheDocument();
});

test("when copying fails, the link is there to select", async () => {
  await renderPair(alone);

  fireEvent.click(screen.getByRole("button", { name: "Copy link" }));

  expect(await screen.findByText(`${window.location.origin}/join/K7QF29`)).toBeInTheDocument();
});

test("Cancel waits while the name is being saved", async () => {
  const api = await renderPair(together);
  api.routes["PATCH /spaces/s1"] = () => new Promise<Response>(() => {});

  fireEvent.click(screen.getByRole("button", { name: "Rename" }));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
});

test("focus returns to Rename when the field closes", async () => {
  await renderPair(together);

  fireEvent.click(screen.getByRole("button", { name: "Rename" }));
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

  expect(screen.getByRole("button", { name: "Rename" })).toHaveFocus();
});
