import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { aPerson, json, renderPage, spaceApi, together } from "@/test-helpers";
import { Welcome } from "./welcome";

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
afterEach(() => {
  vi.unstubAllGlobals();
  router.replace.mockReset();
  router.push.mockReset();
});

function renderWelcome(routes: Parameters<typeof spaceApi>[1] = {}, spaces = [] as (typeof together)[]) {
  const api = spaceApi(together, { "GET /me": () => json(200, aPerson(spaces)), ...routes });
  renderPage(<Welcome />);
  return api;
}

test("a name makes the space and opens it, once", async () => {
  const api = renderWelcome({ "POST /spaces": () => json(201, together) });
  const create = await screen.findByRole("button", { name: "Create space" });
  expect(create).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Space name"), { target: { value: " Weekend plans " } });
  fireEvent.click(create);
  fireEvent.submit(create.closest("form")!);
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/spaces/s1"));
  expect(api.calls("POST /spaces").map(([, init]) => init?.body)).toEqual(['{"name":"Weekend plans"}']);
});

test("a space that could not be made says so and can be tried again", async () => {
  renderWelcome({ "POST /spaces": () => json(500, {}) });
  fireEvent.change(await screen.findByLabelText("Space name"), { target: { value: "Family" } });
  fireEvent.click(screen.getByRole("button", { name: "Create space" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("That didn’t work. Try again.");
  expect(screen.getByRole("button", { name: "Create space" })).toBeEnabled();
});

test.each(["k7qf 29xm", "https://threadlink.example/join/K7QF29XM"])("the code in “%s” opens the invite", async (typed) => {
  renderWelcome();
  fireEvent.change(await screen.findByLabelText("Have an invite code?"), { target: { value: typed } });
  fireEvent.click(screen.getByRole("button", { name: "Join" }));
  expect(router.push).toHaveBeenCalledWith("/join/K7QF29XM");
});

test("something that is no code says what a code looks like", async () => {
  renderWelcome();
  fireEvent.change(await screen.findByLabelText("Have an invite code?"), { target: { value: "hello" } });
  fireEvent.click(screen.getByRole("button", { name: "Join" }));
  expect(screen.getByLabelText("Have an invite code?")).toHaveAccessibleDescription(/8 letters and digits/);
  expect(router.push).not.toHaveBeenCalled();
});

test("somebody with a space goes there", async () => {
  renderWelcome({}, [together]);
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/spaces/s1"));
});
