import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { json, renderInSpace, spaceApi, together } from "@/test-helpers";
import { Tags } from "./tags";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
beforeEach(() => window.history.replaceState(null, ""));
afterEach(() => vi.unstubAllGlobals());

test("the tags can be renamed and deleted, with what that means", async () => {
  const api = spaceApi(together, {
    "GET /spaces/s1/tags": () => json(200, { tags: [{ id: "t1", name: "travel", links: 3 }] }),
    "PATCH /spaces/s1/tags/t1": () => json(409, { error: "tag_exists" }),
    "DELETE /spaces/s1/tags/t1": () => new Response(null, { status: 204 }),
  });
  renderInSpace(<Tags />);
  expect(await screen.findByRole("link", { name: /^travel ?3 links$/ })).toHaveAttribute("href", "/spaces/s1?tag=t1");
  fireEvent.click(screen.getByRole("button", { name: "Rename travel" }));
  const field = screen.getByLabelText("Name of the tag travel");
  fireEvent.change(field, { target: { value: "Food" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("You already have a tag called Food");
  fireEvent.keyDown(field, { key: "Escape" });

  fireEvent.click(screen.getByRole("button", { name: "Delete travel" }));
  expect(screen.getByRole("dialog")).toHaveTextContent("3 links lose this tag. The links stay.");
  fireEvent.click(screen.getByRole("button", { name: "Delete tag" }));
  await waitFor(() => expect(api.calls("DELETE /spaces/s1/tags/t1")).toHaveLength(1));
  await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveFocus());
});
