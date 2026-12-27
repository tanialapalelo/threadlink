import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { countUnsent, keepUnsent, unsentKey } from "@/lib/unsent";
import { asMember, json, maya, renderInSpace, renderPage, spaceApi, together } from "@/test-helpers";
import { DeleteAccount } from "./account/delete/delete-account";
import { LogOut } from "./account/log-out";
import { Leave } from "./spaces/[spaceId]/leave/leave";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "");
});
afterEach(() => {
  vi.unstubAllGlobals();
  router.replace.mockReset();
});

const empty = () => new Response(null, { status: 204 });
const offline = () => Promise.reject(new TypeError("offline"));
const waiting = { id: "a", url: "https://example.com/a", note: "", tags: [] };

test("leaving says what happens and who owns the space then, and starts again", async () => {
  spaceApi(together, { "POST /spaces/s1/leave": empty, "POST /spaces/s1/links": offline });
  keepUnsent(unsentKey("u1", "s1"), waiting);
  renderInSpace(<Leave />);
  expect(await screen.findByRole("heading", { name: "Leave Weekend plans?" })).toBeInTheDocument();
  expect(screen.getByText("Ardi becomes the owner")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Stay" })).toHaveAttribute("href", "/spaces/s1/members");
  fireEvent.click(screen.getByRole("button", { name: "Leave space" }));
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
  expect(countUnsent("u1")).toBe(0);
});

test("nobody else becomes the owner when a member leaves", async () => {
  spaceApi(asMember);
  renderInSpace(<Leave />);
  await screen.findByRole("heading", { name: "Leave Weekend plans?" });
  expect(screen.queryByText(/becomes the owner/)).not.toBeInTheDocument();
});

test("the last person is told that everything goes", async () => {
  spaceApi({ ...together, members: [maya] });
  renderInSpace(<Leave />);
  expect(await screen.findByText(/every link and note is deleted/)).toBeInTheDocument();
});

test("leaving that fails stays; already gone counts as done", async () => {
  const api = spaceApi(together, { "POST /spaces/s1/leave": () => json(500, {}) });
  renderInSpace(<Leave />);
  fireEvent.click(await screen.findByRole("button", { name: "Leave space" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("That didn’t work. Try again.");
  expect(router.replace).not.toHaveBeenCalled();

  api.routes["POST /spaces/s1/leave"] = () => json(404, { error: "not_found" });
  fireEvent.click(screen.getByRole("button", { name: "Leave space" }));
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
});

test("logging out asks first when links are only on this device", async () => {
  const api = spaceApi(together, { "POST /auth/logout": empty, "POST /spaces/s1/links": offline });
  keepUnsent(unsentKey("u1", "s1"), waiting);
  renderPage(<LogOut />);
  fireEvent.click(await screen.findByRole("button", { name: "Log out" }));
  expect(screen.getByRole("dialog")).toHaveTextContent("1 link is only on this device.");
  expect(api.calls("POST /auth/logout")).toHaveLength(0);
  fireEvent.click(screen.getAllByRole("button", { name: "Log out" }).at(-1)!);
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/signin"));
  expect(countUnsent("u1")).toBe(0);
});

test("an account is only deleted after typing the word", async () => {
  const api = spaceApi(together, { "DELETE /me": empty, "POST /auth/logout": empty });
  renderPage(<DeleteAccount />);
  const button = await screen.findByRole("button", { name: "Delete my account" });
  expect(button).toBeDisabled();
  expect(screen.getByText("The links you sent are deleted, with everyone’s notes on them")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Type “delete” to confirm"), { target: { value: " Delete" } });
  fireEvent.click(button);
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/signin?deleted=1"));
  expect(api.calls("DELETE /me")).toHaveLength(1);
  expect(api.calls("POST /auth/logout")).toHaveLength(1);
});

async function deleteIt() {
  renderPage(<DeleteAccount />);
  const button = await screen.findByRole("button", { name: "Delete my account" });
  fireEvent.change(screen.getByLabelText("Type “delete” to confirm"), { target: { value: "delete" } });
  fireEvent.click(button);
  await screen.findByRole("alert");
  return button;
}

test("a session that ended is not taken for a deleted account", async () => {
  spaceApi(together, { "DELETE /me": () => json(401, {}), "POST /auth/refresh": () => json(401, {}) });
  await deleteIt();
  expect(router.replace).not.toHaveBeenCalledWith("/signin?deleted=1");
});

test("signed out after a try without an answer means that try worked", async () => {
  const api = spaceApi(together, { "DELETE /me": () => json(502, {}) });
  const button = await deleteIt();
  api.routes["DELETE /me"] = api.routes["POST /auth/refresh"] = () => json(401, {});
  fireEvent.click(button);
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/signin?deleted=1"));
});
