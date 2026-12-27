import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { fakeApi, json } from "@/test-helpers";

// One router for every render, as in Next.js.
const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeEach(() => {
  // A fresh API client per test, so no access token is left from the last one.
  vi.resetModules();
});
afterEach(() => {
  vi.unstubAllGlobals();
  router.replace.mockReset();
  router.push.mockReset();
});

const lookUp = "GET /invites/K7QF29XM";
const accept = "POST /invites/K7QF29XM/accept";
const invite = () => json(200, { inviter_name: "Maya", space_name: "Weekend plans", members: 3 });
const signedOut = () => json(401, { error: "session_expired" });
const refused = (status: number, code: string) => () => json(status, { error: code });

async function renderJoin(code = "K7QF29XM") {
  const { Join } = await import("./join");
  render(<Join code={code} googleClientId={null} siteUrl="https://site.example" testLogin />);
}

test("shows who invites, to what, and the privacy links to a signed-out person", async () => {
  fakeApi({ "POST /auth/refresh": signedOut, [lookUp]: invite });
  await renderJoin();
  expect(await screen.findByRole("heading", { name: "Maya invited you to Weekend plans" })).toBeInTheDocument();
  expect(screen.getByText("3 people")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "https://site.example/privacy");
  expect(screen.queryByRole("button", { name: "Join" })).not.toBeInTheDocument();
});

test("signing in joins right away", async () => {
  fakeApi({
    "POST /auth/refresh": signedOut,
    "POST /auth/test-login": () => json(200, { access_token: "access" }),
    [lookUp]: invite,
    [accept]: () => json(200, { id: "s1" }),
  });
  await renderJoin();
  fireEvent.change(await screen.findByLabelText("Name for test sign-in"), { target: { value: "Ardi" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in for testing" }));
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/spaces/s1"));
});

test("a signed-in person joins with one tap, and a second tap sends nothing", async () => {
  const api = fakeApi({ [lookUp]: invite, [accept]: () => json(200, { id: "s1" }) });
  await renderJoin("k7qf29xm");
  const join = await screen.findByRole("button", { name: "Join" });
  expect(api.calls(accept)).toHaveLength(0);
  fireEvent.click(join);
  fireEvent.click(join);
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/spaces/s1"));
  expect(api.calls(accept)).toHaveLength(1);
});

test.each([
  ["too_many_spaces", "You can be in 20 spaces. Leave one first."],
  ["space_full", "This space is full. It can have 20 people."],
  ["other", "That didn’t work. Try again."],
])("%s says why joining did not work", async (code, text) => {
  fakeApi({ [lookUp]: invite, [accept]: refused(409, code) });
  await renderJoin();
  fireEvent.click(await screen.findByRole("button", { name: "Join" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(text);
  expect(screen.getByRole("button", { name: "Join" })).toBeEnabled();
});

test("a dead invite says so, also when it dies while the page is open, and takes a newer code", async () => {
  fakeApi({ [lookUp]: invite, [accept]: refused(404, "invalid_invite") });
  await renderJoin();
  fireEvent.click(await screen.findByRole("button", { name: "Join" }));
  expect(await screen.findByRole("heading", { name: "This invite doesn’t work" })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Have an invite code?"), { target: { value: "abcd 2345" } });
  fireEvent.click(screen.getByRole("button", { name: "Join" }));
  expect(router.push).toHaveBeenCalledWith("/join/ABCD2345");
});

test("something that cannot be a code is not sent to the API", async () => {
  const api = fakeApi({});
  await renderJoin("../../me");
  expect(await screen.findByRole("heading", { name: "This invite doesn’t work" })).toBeInTheDocument();
  expect(api.calls("GET /invites/ME")).toHaveLength(0);
});

test("too many tries says to wait", async () => {
  fakeApi({ [lookUp]: refused(429, "too_many_tries") });
  await renderJoin();
  expect(await screen.findByRole("heading", { name: "Too many tries. Wait a minute and try again." })).toBeInTheDocument();
});

test("an API that is down can be tried again", async () => {
  const api = fakeApi({ [lookUp]: () => json(500, {}) });
  await renderJoin();
  const retry = await screen.findByRole("button", { name: "Try again" });
  api.routes[lookUp] = invite;
  fireEvent.click(retry);
  expect(await screen.findByRole("button", { name: "Join" })).toBeInTheDocument();
});
