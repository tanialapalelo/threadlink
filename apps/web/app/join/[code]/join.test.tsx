import { fireEvent, render, screen } from "@testing-library/react";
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

const invite = () => json(200, { inviter_name: "Maya", space_name: null });
const signedOut = () => json(401, { error: "session_expired" });
const refused = (status: number, code: string) => () => json(status, { error: code });
const me = (spaceId: string | null) => () => json(200, { name: "Ardi", space_id: spaceId });

function space(members: string[], code: string | null = null) {
  return () =>
    json(200, {
      id: "s1",
      name: null,
      closed: false,
      members: members.map((name, i) => ({ name, you: i === 0 })),
      invite: code && { code, expires_at: "2026-12-31T00:00:00Z" },
    });
}

async function renderJoin(code = "K7QF29") {
  const { Join } = await import("./join");
  render(<Join code={code} googleClientId={null} siteUrl="https://site.example" testLogin />);
}

async function signInForTest() {
  fireEvent.change(await screen.findByLabelText("Name for test sign-in"), { target: { value: "Ardi" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in for testing" }));
}

test("shows who invites, the space name and the privacy links to a signed-out person", async () => {
  fakeApi({
    "POST /auth/refresh": signedOut,
    "GET /invites/K7QF29": () => json(200, { inviter_name: "Maya", space_name: "Weekend plans" }),
  });
  await renderJoin();

  expect(await screen.findByRole("heading", { name: "Maya wants to share links with you" })).toBeInTheDocument();
  expect(screen.getByText("Space: Weekend plans")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "https://site.example/privacy");
  expect(screen.queryByRole("button", { name: "Join" })).not.toBeInTheDocument();
});

test("signing in on this page joins at once and goes to the feed", async () => {
  const api = fakeApi({
    "POST /auth/refresh": signedOut,
    "GET /invites/K7QF29": invite,
    "POST /auth/test-login": () => json(200, { access_token: "access" }),
    "POST /invites/K7QF29/accept": space(["Ardi", "Maya"]),
  });
  await renderJoin();

  await signInForTest();

  await vi.waitFor(() => expect(router.replace).toHaveBeenCalledWith("/feed"));
  expect(api.calls("POST /invites/K7QF29/accept")).toHaveLength(1);
});

test("a signed-in person sees Join, which joins", async () => {
  const api = fakeApi({
    "GET /invites/K7QF29": invite,
    "GET /me": me(null),
    "POST /invites/K7QF29/accept": space(["Ardi", "Maya"]),
  });
  await renderJoin();

  fireEvent.click(await screen.findByRole("button", { name: "Join" }));

  await vi.waitFor(() => expect(router.replace).toHaveBeenCalledWith("/feed"));
  expect(api.calls("POST /invites/K7QF29/accept")).toHaveLength(1);
});

test("a person alone in a space can still join", async () => {
  fakeApi({ "GET /invites/K7QF29": invite, "GET /me": me("s1"), "GET /spaces/s1": space(["Ardi"], "ABCDEF") });
  await renderJoin();

  expect(await screen.findByRole("button", { name: "Join" })).toBeInTheDocument();
});

test("a failed join says so and can be tried again", async () => {
  fakeApi({ "GET /invites/K7QF29": invite, "GET /me": me(null), "POST /invites/K7QF29/accept": () => json(500, {}) });
  await renderJoin();

  fireEvent.click(await screen.findByRole("button", { name: "Join" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("That didn’t work. Try again.");
  expect(screen.getByRole("button", { name: "Join" })).toBeEnabled();
});

test("a code that stopped working while the page was open shows that page", async () => {
  fakeApi({
    "GET /invites/K7QF29": invite,
    "GET /me": me(null),
    "POST /invites/K7QF29/accept": refused(404, "invalid_invite"),
  });
  await renderJoin();

  fireEvent.click(await screen.findByRole("button", { name: "Join" }));

  expect(await screen.findByRole("heading", { name: "This invite no longer works" })).toBeInTheDocument();
});

test("an unknown, expired, replaced or used code says it no longer works, with a field for another", async () => {
  fakeApi({ "POST /auth/refresh": signedOut, "GET /invites/K7QF29": refused(404, "invalid_invite") });
  await renderJoin();

  expect(await screen.findByRole("heading", { name: "This invite no longer works" })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Have a newer code?"), { target: { value: "abc 234" } });
  fireEvent.click(screen.getByRole("button", { name: "Join" }));

  expect(router.push).toHaveBeenCalledWith("/join/ABC234");
});

test.each(["..", "abc", "K7QF29x", "a/b"])("the address %s is not a code and is never sent", async (code) => {
  const api = fakeApi({ "POST /auth/refresh": signedOut });
  await renderJoin(code);

  expect(await screen.findByRole("heading", { name: "This invite no longer works" })).toBeInTheDocument();
  expect(api.calls(`GET /invites/${code}`)).toHaveLength(0);
});

test("too many lookups says to wait", async () => {
  fakeApi({ "POST /auth/refresh": signedOut, "GET /invites/K7QF29": refused(429, "too_many_requests") });
  await renderJoin();

  expect(await screen.findByRole("heading", { name: "Too many tries. Wait a minute and try again." })).toBeInTheDocument();
});

test("a server error shows Try again, and trying again works", async () => {
  const api = fakeApi({ "POST /auth/refresh": signedOut, "GET /invites/K7QF29": () => json(500, {}) });
  await renderJoin();

  const retry = await screen.findByRole("button", { name: "Try again" });
  api.routes["GET /invites/K7QF29"] = invite;
  fireEvent.click(retry);

  expect(await screen.findByRole("heading", { name: "Maya wants to share links with you" })).toBeInTheDocument();
});

test("a person in a two-person space is told so, with a way to their space", async () => {
  fakeApi({ "GET /invites/K7QF29": invite, "GET /me": me("s1"), "GET /spaces/s1": space(["Ardi", "Dewi Lestari"]) });
  await renderJoin();

  expect(await screen.findByRole("heading", { name: "You’re already in a space with Dewi" })).toBeInTheDocument();
  expect(
    screen.getByText(
      "You can be in one space at a time. To join Maya, leave your space with Dewi first, then open this invite again.",
    ),
  ).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Go to my space" })).toHaveAttribute("href", "/feed");
  expect(screen.getByRole("link", { name: "How leaving works" })).toHaveAttribute("href", "/space/leave");
});

test("a live invite to your own space goes to the feed", async () => {
  fakeApi({ "GET /invites/K7QF29": invite, "GET /me": me("s1"), "GET /spaces/s1": space(["Ardi"], "K7QF29") });
  await renderJoin("k7qf29");

  await vi.waitFor(() => expect(router.replace).toHaveBeenCalledWith("/feed"));
});

test("signing in while already paired shows whose space it is", async () => {
  fakeApi({
    "POST /auth/refresh": signedOut,
    "GET /invites/K7QF29": invite,
    "POST /auth/test-login": () => json(200, { access_token: "access" }),
    "POST /invites/K7QF29/accept": refused(409, "already_in_space"),
    "GET /me": me("s1"),
    "GET /spaces/s1": space(["Ardi", "Dewi"]),
  });
  // Signed out until the person signs in on the page.
  const api = await import("@/lib/api");
  const restore = vi.spyOn(api.api, "restoreSession").mockRejectedValueOnce(new api.ApiError("signed_out", 401));
  await renderJoin();

  await signInForTest();

  expect(await screen.findByRole("heading", { name: "You’re already in a space with Dewi" })).toBeInTheDocument();
  restore.mockRestore();
});

test("alone in a space that has links: leaving comes first", async () => {
  fakeApi({
    "GET /invites/K7QF29": invite,
    "GET /me": me("s1"),
    "GET /spaces/s1": space(["Ardi"]),
    "POST /invites/K7QF29/accept": refused(409, "already_in_space"),
  });
  await renderJoin();

  fireEvent.click(await screen.findByRole("button", { name: "Join" }));

  expect(await screen.findByRole("heading", { name: "You already have a space with links in it" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "How leaving works" })).toHaveAttribute("href", "/space/leave");
});
