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
});
afterEach(() => {
  vi.unstubAllGlobals();
  replace.mockReset();
});

async function renderHome(refresh: () => Response | Promise<Response>) {
  vi.stubGlobal("fetch", vi.fn(async () => refresh()));
  const { default: Home } = await import("./page");
  return render(<Home />);
}

test("goes to /feed when signed in, and shows nothing itself", async () => {
  const { container } = await renderHome(() => json(200, { access_token: "access" }));

  expect(container).toBeEmptyDOMElement();
  await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/feed"));
  expect(container).toBeEmptyDOMElement();
});

test("goes to /signin when signed out", async () => {
  await renderHome(() => json(401, { error: { code: "session_expired" } }));

  await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/signin"));
});

test("goes to /feed on a server error, which shows the problem there, and doesn't sign out", async () => {
  await renderHome(() => json(500, {}));

  await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/feed"));
  expect(replace).not.toHaveBeenCalledWith("/signin");
});
