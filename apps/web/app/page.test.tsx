import { render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

beforeEach(() => {
  // A fresh API client per test, so no access token is left from the last one.
  vi.resetModules();
  localStorage.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  replace.mockReset();
});

async function renderHome(answers: Record<string, () => Response>) {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => (answers[url] ?? (() => json(500, {})))()));
  const { default: Home } = await import("./page");
  return render(<Home />);
}

const signedIn = { "/api/auth/refresh": () => json(200, { access_token: "access" }) };
const me = (...ids: string[]) => () =>
  json(200, { id: "u1", name: "Maya", spaces: ids.map((id) => ({ id, name: id, members: 1, unseen: 0 })) });

test("goes to the space that was open last, and shows nothing itself", async () => {
  localStorage.setItem("threadlink.last-space.u1", "s2");
  const { container } = await renderHome({ ...signedIn, "/api/me": me("s1", "s2") });

  await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/spaces/s2"));
  expect(container).toBeEmptyDOMElement();
});

test("goes to the first space when the last one is not theirs anymore", async () => {
  localStorage.setItem("threadlink.last-space.u1", "gone");
  await renderHome({ ...signedIn, "/api/me": me("s1", "s2") });
  await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/spaces/s1"));
});

test("goes to the first step without a space", async () => {
  await renderHome({ ...signedIn, "/api/me": me() });
  await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/welcome"));
});

test("goes to /signin when signed out", async () => {
  await renderHome({ "/api/auth/refresh": () => json(401, { error: "session_expired" }) });
  await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/signin"));
});

test("goes to a page that shows the problem on a server error, and doesn't sign out", async () => {
  await renderHome({});
  await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/spaces"));
  expect(replace).not.toHaveBeenCalledWith("/signin");
});
