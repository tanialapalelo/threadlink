import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

// Answers like the API: `refresh` decides what /api/auth/refresh returns.
let refresh: () => Response;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  // A fresh API client per test, so no access token is left from the last one.
  vi.resetModules();
  window.history.replaceState(null, "", "/saved");
  refresh = () => json(200, { access_token: "access" });
  fetchMock = vi.fn(async (url: string) => {
    if (url === "/api/auth/refresh") return refresh();
    return json(200, {});
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  replace.mockReset();
});

async function renderGate() {
  const { SessionGate } = await import("./session-gate");
  const { api } = await import("@/lib/api");
  render(
    <SessionGate>
      <p>signed-in page</p>
    </SessionGate>,
  );
  return api;
}

test("refreshes the session on load, then shows the page", async () => {
  await renderGate();

  expect(screen.queryByText("signed-in page")).not.toBeInTheDocument();
  expect(await screen.findByText("signed-in page")).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledWith("/api/auth/refresh", expect.objectContaining({ method: "POST" }));
  expect(replace).not.toHaveBeenCalled();
});

test("shows the loading placeholders while the session is refreshed", async () => {
  vi.useFakeTimers();
  // The API takes its time.
  fetchMock.mockImplementation(() => new Promise(() => {}));
  await renderGate();

  act(() => vi.advanceTimersByTime(300));
  expect(screen.getByRole("status", { name: "Loading" })).toBeInTheDocument();
  expect(screen.queryByText("signed-in page")).not.toBeInTheDocument();
});

test("without a session goes to sign-in and asks to come back to this page", async () => {
  window.history.replaceState(null, "", "/saved");
  refresh = () => json(401, { error: "session_expired" });
  await renderGate();

  await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/signin?next=%2Fsaved"));
  expect(screen.queryByText("signed-in page")).not.toBeInTheDocument();
});

test("a server error on load shows Try again and does not sign the person out", async () => {
  refresh = () => json(500, { error: "internal" });
  await renderGate();

  const retry = await screen.findByRole("button", { name: "Try again" });
  expect(replace).not.toHaveBeenCalled();
  expect(fetchMock.mock.calls.filter(([url]) => url === "/api/auth/logout")).toHaveLength(0);

  refresh = () => json(200, { access_token: "access" });
  fireEvent.click(retry);
  expect(await screen.findByText("signed-in page")).toBeInTheDocument();
  expect(replace).not.toHaveBeenCalled();
});

test("an API that doesn't answer on load shows Try again and does not sign the person out", async () => {
  fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
  await renderGate();

  expect(await screen.findByRole("button", { name: "Try again" })).toBeInTheDocument();
  expect(replace).not.toHaveBeenCalled();
});

test("a session that ends while the app is open goes to sign-in with the signed-out message", async () => {
  const api = await renderGate();
  await screen.findByText("signed-in page");

  // Later the access token has expired and the session can't be refreshed.
  fetchMock.mockImplementation(async (url: string) =>
    url === "/api/auth/refresh" ? json(401, { error: "session_expired" }) : json(401, {}),
  );
  await expect(api.request("/spaces")).rejects.toMatchObject({ kind: "signed_out" });

  expect(replace).toHaveBeenCalledWith("/signin?next=%2Fsaved&ended=1");
});

test("reloads when somebody signs in or out in another tab", async () => {
  const reload = vi.fn();
  vi.stubGlobal("location", { ...window.location, pathname: "/saved", search: "", reload });
  await renderGate();
  await screen.findByText("signed-in page");
  fireEvent(window, new StorageEvent("storage", { key: "something-else" }));
  expect(reload).not.toHaveBeenCalled();
  fireEvent(window, new StorageEvent("storage", { key: "threadlink.session-changed" }));
  expect(reload).toHaveBeenCalled();
});
