import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import Feed from "./feed/page";
import Saved from "./saved/page";
import Space from "./space/page";
import ShellLayout from "./layout";

const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ usePathname: () => "/feed", useRouter: () => ({ replace }) }));

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(async (url: string) => {
    if (url === "/api/auth/refresh") return json(200, { access_token: "access" });
    if (url === "/api/auth/logout") return new Response(null, { status: 204 });
    if (url === "/api/me") return json(200, { name: "Maya", space_id: "s1" });
    if (url === "/api/spaces/s1") return json(200, { id: "s1", name: null, closed: false, members: [], invite: null });
    return json(200, {});
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  replace.mockReset();
});

test.each([
  ["Feed", Feed],
  ["Saved", Saved],
  ["Pair", Space],
])("the %s page has its title", (title, Page) => {
  render(<Page />);
  expect(screen.getByRole("heading", { level: 1, name: title })).toBeInTheDocument();
});

test("the shell has navigation, the page once signed in, and an empty detail pane", async () => {
  render(
    <ShellLayout>
      <p>page</p>
    </ShellLayout>,
  );
  expect(screen.getByRole("navigation", { name: "Main" })).toBeInTheDocument();
  expect(await screen.findByText("page")).toBeInTheDocument();
  expect(screen.getByRole("main")).toHaveTextContent("page");
  expect(screen.getByRole("complementary", { name: "Details" })).toBeEmptyDOMElement();
});

test("Log out on the Pair page ends the session on the server and goes to sign-in", async () => {
  render(<Space />);

  fireEvent.click(screen.getByRole("button", { name: "Log out" }));

  await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/signin"));
  const [, init] = fetchMock.mock.calls.find(([url]) => url === "/api/auth/logout") as [string, RequestInit];
  expect(init.method).toBe("POST");
  expect(new Headers(init.headers).get("X-ThreadLink-Client")).toBe("web");
});

test("a failed log out says so and stays", async () => {
  fetchMock.mockResolvedValue(json(500, {}));
  render(<Space />);

  fireEvent.click(screen.getByRole("button", { name: "Log out" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Logging out didn’t work. Try again.");
  expect(screen.getByRole("button", { name: "Log out" })).toBeEnabled();
  expect(replace).not.toHaveBeenCalled();
});

test("the shell sends a person without a space to /welcome", async () => {
  fetchMock.mockImplementation(async (url: string) =>
    url === "/api/auth/refresh" ? json(200, { access_token: "access" }) : json(200, { name: "Maya", space_id: null }),
  );
  render(
    <ShellLayout>
      <p>page</p>
    </ShellLayout>,
  );

  await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/welcome"));
  expect(screen.queryByText("page")).not.toBeInTheDocument();
});
