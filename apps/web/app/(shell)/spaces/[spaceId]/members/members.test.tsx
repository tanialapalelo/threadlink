import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { asMember, json, maya, renderInSpace, spaceApi, together } from "@/test-helpers";
import { Members } from "./members";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
beforeEach(() => window.history.replaceState(null, ""));
afterEach(() => vi.unstubAllGlobals());

const invite = { code: "K7QF29XM", expires_at: "2027-01-03T12:00:00Z" };
const show = () => renderInSpace(<Members />);

test("the owner removes somebody after a question", async () => {
  const api = spaceApi(together, {
    "DELETE /spaces/s1/members/u2": () => json(200, { ...together, members: [maya] }),
  });
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Remove Ardi" }));
  expect(screen.getByRole("dialog", { name: "Remove Ardi from Weekend plans?" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
  expect(api.calls("DELETE /spaces/s1/members/u2")).toHaveLength(0);
  api.routes["GET /spaces/s1"] = () => json(200, { ...together, members: [maya] });
  fireEvent.click(screen.getAllByRole("button", { name: "Remove Ardi" }).at(-1)!);
  await waitFor(() => expect(screen.queryByText("Ardi Wijaya")).not.toBeInTheDocument());
  expect(api.calls("DELETE /spaces/s1/members/u2")).toHaveLength(1);
});

test("a member can pass the invite on, but not change it or remove anybody", async () => {
  spaceApi({ ...asMember, invite });
  show();
  expect(await screen.findByText("K7QF 29XM")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Copy link" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Turn off the link" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^Remove/ })).not.toBeInTheDocument();
});

test("the owner turns the link off and makes a new one", async () => {
  spaceApi({ ...together, invite }, {
    "DELETE /spaces/s1/invite": () => json(200, together),
    "POST /spaces/s1/invite": () => json(200, { ...together, invite: { ...invite, code: "ABCD2345" } }),
  });
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Turn off the link" }));
  expect(await screen.findByText("The link no longer works")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Make an invite link" }));
  expect(await screen.findByText("ABCD 2345")).toBeInTheDocument();
});

test("anybody can rename the space, and the focus goes back", async () => {
  const api = spaceApi(asMember, { "PATCH /spaces/s1": () => json(200, { ...asMember, name: "Trips" }) });
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Rename" }));
  fireEvent.change(screen.getByLabelText("Space name"), { target: { value: " Trips " } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByRole("heading", { level: 1, name: "Trips" })).toBeInTheDocument();
  expect(api.calls("PATCH /spaces/s1")[0][1]?.body).toBe('{"name":"Trips"}');
  expect(screen.getByRole("button", { name: "Rename" })).toHaveFocus();
});
