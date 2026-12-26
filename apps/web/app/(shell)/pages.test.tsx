import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { keepUnsent, readUnsent, unsentKey } from "@/lib/unsent";
import { fakeApi, json, spaceApi, together } from "@/test-helpers";
import ShellLayout from "./layout";
import Space from "./space/page";

const nav = vi.hoisted(() => ({ router: { replace: vi.fn(), back: vi.fn() }, path: "/space" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.path,
  useRouter: () => nav.router,
  useSearchParams: () => new URLSearchParams(),
}));
const { replace } = nav.router;

beforeEach(() => {
  nav.path = "/space";
  localStorage.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  replace.mockReset();
});

const loggedOut = { "POST /auth/logout": () => new Response(null, { status: 204 }) };

async function renderPairPage() {
  render(
    <ShellLayout>
      <Space />
    </ShellLayout>,
  );
  return screen.findByRole("button", { name: "Log out" });
}

test("the shell has navigation and the page once signed in", async () => {
  spaceApi(together);
  nav.path = "/feed/l1";
  render(
    <ShellLayout>
      <p>page</p>
    </ShellLayout>,
  );
  expect(await screen.findByText("page")).toBeInTheDocument();
  expect(screen.getByRole("main")).toHaveTextContent("page");
  // An open link is still part of the feed.
  expect(screen.getByRole("link", { name: "Feed" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("link", { name: "Saved" })).not.toHaveAttribute("aria-current");
});

test("Log out on the Pair page ends the session on the server and goes to sign-in", async () => {
  const api = spaceApi(together, loggedOut);
  fireEvent.click(await renderPairPage());

  await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/signin"));
  const [, init] = api.calls("POST /auth/logout")[0];
  expect(new Headers(init?.headers).get("X-ThreadLink-Client")).toBe("web");
});

test("a failed log out says so and stays", async () => {
  spaceApi(together, { "POST /auth/logout": () => json(500, {}) });
  fireEvent.click(await renderPairPage());

  expect(await screen.findByText("Logging out didn’t work. Try again.")).toHaveAttribute("role", "alert");
  expect(screen.getByRole("button", { name: "Log out" })).toBeEnabled();
  expect(replace).not.toHaveBeenCalled();
});

test("Log out asks first when links are not sent, and then deletes them", async () => {
  const key = unsentKey("u1", "s1");
  keepUnsent(key, { id: "n1", url: "https://example.com", note: "", tags: [] });
  const api = spaceApi(together, loggedOut);
  fireEvent.click(await renderPairPage());

  const dialog = await screen.findByRole("dialog", { name: "Log out and delete what isn’t sent?" });
  expect(dialog).toHaveTextContent("1 link is only on this device.");
  expect(api.calls("POST /auth/logout")).toHaveLength(0);
  expect(screen.getByRole("button", { name: "Stay logged in" })).toHaveFocus();

  fireEvent.click(screen.getAllByRole("button", { name: "Log out" }).at(-1)!);
  await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/signin"));
  expect(readUnsent(key)).toEqual([]);
});

test("the Pair page leads to leaving and deleting, and a closed space hides the rest", async () => {
  spaceApi({ ...together, closed: true, members: [together.members[0]], left: { name: "Ardi", at: "2026-12-20T12:00:00" } });
  await renderPairPage();

  expect(screen.getByRole("link", { name: "Leave this space" })).toHaveAttribute("href", "/space/leave");
  expect(screen.getByRole("link", { name: "Delete my account" })).toHaveAttribute("href", "/space/delete-account");
  expect(screen.queryByRole("link", { name: "Share from your phone" })).not.toBeInTheDocument();
});

test("the shell sends a person without a space to /welcome", async () => {
  fakeApi({ "GET /me": () => json(200, { id: "u1", name: "Maya", space_id: null }) });
  render(
    <ShellLayout>
      <p>page</p>
    </ShellLayout>,
  );

  await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/welcome"));
  expect(screen.queryByText("page")).not.toBeInTheDocument();
});
