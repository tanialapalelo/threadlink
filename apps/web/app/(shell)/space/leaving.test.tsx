import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { json, maya, spaceApi, together } from "@/test-helpers";
import { SpaceGate } from "../space-gate";
import { DeleteAccount } from "./delete-account/delete-account";
import { Leave } from "./leave/leave";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
afterEach(() => {
  vi.unstubAllGlobals();
  router.replace.mockReset();
});

const empty = () => new Response(null, { status: 204 });
const show = (page: ReactNode) => render(<SpaceGate>{page}</SpaceGate>);

test("leaving says what happens to both, and then starts again", async () => {
  spaceApi(together, { "POST /spaces/s1/leave": empty });
  show(<Leave />);
  expect(await screen.findByRole("heading", { name: "Leave your space with Ardi?" })).toBeInTheDocument();
  expect(screen.getByText("Ardi can still read them, but nothing new can be added")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Stay" })).toHaveAttribute("href", "/space");
  fireEvent.click(screen.getByRole("button", { name: "Leave space" }));
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/welcome"));
});

test("the last person is told that everything goes", async () => {
  spaceApi({ ...together, members: [maya] });
  show(<Leave />);
  expect(await screen.findByText("Every link and note in it is deleted. This can’t be undone.")).toBeInTheDocument();
});

test("leaving that fails stays; already gone counts as done", async () => {
  const api = spaceApi(together, { "POST /spaces/s1/leave": () => json(500, {}) });
  show(<Leave />);
  fireEvent.click(await screen.findByRole("button", { name: "Leave space" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("That didn’t work. Try again.");
  expect(router.replace).not.toHaveBeenCalled();

  api.routes["POST /spaces/s1/leave"] = () => json(404, { error: "not_found" });
  fireEvent.click(screen.getByRole("button", { name: "Leave space" }));
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/welcome"));
});

test("an account is only deleted after typing the word", async () => {
  const api = spaceApi(together, { "DELETE /me": empty, "POST /auth/logout": empty });
  show(<DeleteAccount />);
  const button = await screen.findByRole("button", { name: "Delete my account" });
  expect(button).toBeDisabled();
  expect(screen.getByText("The links you sent are deleted, with Ardi’s notes on them")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Type “delete” to confirm"), { target: { value: " Delete" } });
  fireEvent.click(button);
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/signin?deleted=1"));
  expect(api.calls("DELETE /me")).toHaveLength(1);
  expect(api.calls("POST /auth/logout")).toHaveLength(1);
});

async function deleteIt() {
  show(<DeleteAccount />);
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
