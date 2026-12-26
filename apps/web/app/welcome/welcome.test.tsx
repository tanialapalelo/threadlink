import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { fakeApi, json } from "@/test-helpers";
import { Welcome } from "./welcome";

// One router for every render, as in Next.js.
const router = vi.hoisted(() => ({ replace: vi.fn() }));
const { replace } = router;
vi.mock("next/navigation", () => ({ useRouter: () => router }));

afterEach(() => {
  vi.unstubAllGlobals();
  replace.mockReset();
  Reflect.deleteProperty(navigator, "share");
  Reflect.deleteProperty(navigator, "clipboard");
});

const space = {
  id: "s1",
  name: null,
  closed: false,
  members: [{ name: "Maya", you: true }],
  invite: { code: "K7QF29", expires_at: "2026-12-31T00:00:00Z" },
};
const link = `${window.location.origin}/join/K7QF29`;

function withoutSpace() {
  return fakeApi({
    "GET /me": () => json(200, { name: "Maya", space_id: null }),
    "POST /spaces": () => json(201, space),
  });
}

async function toInviteStep() {
  render(<Welcome />);
  fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
  await screen.findByRole("heading", { name: "Invite your person" });
}

test("a person with a space goes to the feed", async () => {
  fakeApi({ "GET /me": () => json(200, { name: "Maya", space_id: "s1" }) });
  render(<Welcome />);

  await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/feed"));
  expect(screen.queryByRole("heading")).not.toBeInTheDocument();
});

test("step 2 asks for a name, empty with a placeholder", async () => {
  withoutSpace();
  render(<Welcome />);

  expect(await screen.findByRole("heading", { name: "Name your space" })).toBeInTheDocument();
  expect(screen.getByText("Step 2 of 3")).toBeInTheDocument();
  expect(screen.getByLabelText("Space name")).toHaveValue("");
  expect(screen.getByLabelText("Space name")).toHaveAttribute("placeholder", "Weekend plans");
});

test("Continue creates the space once, with the name or without", async () => {
  const api = withoutSpace();
  render(<Welcome />);
  fireEvent.change(await screen.findByLabelText("Space name"), { target: { value: "Us" } });

  const button = screen.getByRole("button", { name: "Continue" });
  fireEvent.click(button);
  fireEvent.click(button);

  await screen.findByRole("heading", { name: "Invite your person" });
  expect(api.calls("POST /spaces")).toHaveLength(1);
  expect(JSON.parse(String(api.calls("POST /spaces")[0][1]?.body))).toEqual({ name: "Us" });
});

test("a failure keeps the text and shows one sentence", async () => {
  const api = withoutSpace();
  api.routes["POST /spaces"] = () => json(500, {});
  render(<Welcome />);
  fireEvent.change(await screen.findByLabelText("Space name"), { target: { value: "Us" } });
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("That didn’t work. Try again.");
  expect(screen.getByLabelText("Space name")).toHaveValue("Us");
  expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
});

test("already in a space goes to the feed", async () => {
  const api = withoutSpace();
  api.routes["POST /spaces"] = () => json(409, { error: "already_in_space" });
  render(<Welcome />);
  fireEvent.click(await screen.findByRole("button", { name: "Continue" }));

  await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/feed"));
});

test("step 3 shows the link and the code in two groups", async () => {
  withoutSpace();
  await toInviteStep();

  expect(screen.getByText("Step 3 of 3")).toBeInTheDocument();
  expect(screen.getByText(link)).toBeInTheDocument();
  expect(screen.getByText("K7Q F29")).toBeInTheDocument();
});

test("Copy link copies the link and says so", async () => {
  const writeText = vi.fn(async () => {});
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  withoutSpace();
  await toInviteStep();

  fireEvent.click(screen.getByRole("button", { name: "Copy link" }));

  expect(await screen.findByText("Link copied")).toHaveAttribute("role", "status");
  expect(writeText).toHaveBeenCalledWith(link);
});

test("says so when copying is not possible", async () => {
  withoutSpace();
  await toInviteStep();

  fireEvent.click(screen.getByRole("button", { name: "Copy link" }));

  expect(await screen.findByText("Couldn’t copy. Select the link and copy it.")).toHaveAttribute("role", "status");
});

test("Share invite opens the share menu with the link", async () => {
  const share = vi.fn(async () => {});
  Object.defineProperty(navigator, "share", { value: share, configurable: true });
  withoutSpace();
  await toInviteStep();

  fireEvent.click(screen.getByRole("button", { name: "Share invite" }));

  expect(share).toHaveBeenCalledWith({ url: link });
});

test("there is no Share invite without a share menu", async () => {
  withoutSpace();
  await toInviteStep();

  expect(screen.queryByRole("button", { name: "Share invite" })).not.toBeInTheDocument();
});

test("Continue on step 3 goes to the feed", async () => {
  withoutSpace();
  await toInviteStep();

  fireEvent.click(screen.getByRole("button", { name: "Continue" }));

  expect(replace).toHaveBeenCalledWith("/feed");
});

test("step 3 takes the focus, so it is announced", async () => {
  withoutSpace();
  await toInviteStep();

  expect(screen.getByRole("heading", { name: "Invite your person" })).toHaveFocus();
});
