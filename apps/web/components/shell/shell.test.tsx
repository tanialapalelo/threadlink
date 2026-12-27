import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { aPerson, json, spaceApi, together } from "@/test-helpers";
import { Shell } from "./shell";

const nav = vi.hoisted(() => ({ router: { replace: vi.fn(), push: vi.fn() } }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ spaceId: "s1" }),
  usePathname: () => "/spaces/s1/notes",
  useRouter: () => nav.router,
}));
beforeEach(() => window.history.replaceState(null, ""));
afterEach(() => vi.unstubAllGlobals());

async function renderShell(routes: Parameters<typeof spaceApi>[1] = {}) {
  const family = { ...together, id: "s2", name: "Family" };
  const person = aPerson([together, family]);
  person.spaces[1].unseen = 120;
  const api = spaceApi(together, { "GET /me": () => json(200, person), ...routes });
  render(<Shell>content</Shell>);
  await screen.findAllByRole("navigation", { name: "Main" });
  return api;
}

test("the sidebar lists the spaces, with what is unread, and marks the open one", async () => {
  await renderShell();
  const [side] = screen.getAllByRole("navigation", { name: "Main" });
  expect(within(side).getByRole("link", { name: "Weekend plans" })).toHaveAttribute("aria-current", "page");
  const other = within(side).getByRole("link", { name: /^Family ?120 unread$/ });
  expect(other).toHaveAttribute("href", "/spaces/s2");
  expect(other).toHaveTextContent("99+");
});

test("the bar of a phone stays in the space", async () => {
  await renderShell();
  const bar = screen.getAllByRole("navigation", { name: "Main" })[1];
  expect(within(bar).getByRole("link", { name: "Links" })).toHaveAttribute("href", "/spaces/s1");
  expect(within(bar).getByRole("link", { name: "Notes" })).toHaveAttribute("aria-current", "page");
  expect(within(bar).getByRole("link", { name: "Add link" })).toHaveAttribute("href", "/share?space=s1");
});

test("a new space opens once it is made; a full account says why not", async () => {
  const api = await renderShell({ "POST /spaces": () => json(409, { error: "too_many_spaces" }) });
  fireEvent.click(screen.getByRole("button", { name: "New space" }));
  fireEvent.change(screen.getByLabelText("Space name"), { target: { value: "Work" } });
  fireEvent.click(screen.getByRole("button", { name: "Create space" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("You can be in 20 spaces. Leave one first.");
  api.routes["POST /spaces"] = () => json(201, { ...together, id: "s3" });
  fireEvent.click(screen.getByRole("button", { name: "Create space" }));
  await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith("/spaces/s3"));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
