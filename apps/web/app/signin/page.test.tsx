import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import SignInPage from "./page";

const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  replace.mockReset();
  delete window.google;
  document.querySelectorAll("script").forEach((s) => s.remove());
});

function settings(env: Record<string, string>) {
  for (const name of ["GOOGLE_CLIENT_ID", "SITE_URL", "TEST_LOGIN"]) vi.stubEnv(name, env[name] ?? "");
}

function page(searchParams: Record<string, string | string[]> = {}) {
  return SignInPage({ searchParams: Promise.resolve(searchParams) });
}

test("reads the settings when the page is requested", async () => {
  settings({ GOOGLE_CLIENT_ID: "client.example", SITE_URL: "https://site.example", TEST_LOGIN: "true" });
  render(await page());
  expect(document.querySelector('script[src="https://accounts.google.com/gsi/client"]')).not.toBeNull();
  expect(screen.getByLabelText("Name for test sign-in")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "https://site.example/privacy");
});

test("without settings: no Google button, no test field, no links", async () => {
  settings({});
  render(await page());
  expect(screen.getByText("Google sign-in isn’t set up here.")).toBeInTheDocument();
  expect(document.querySelector("script")).toBeNull();
  expect(screen.queryByLabelText("Name for test sign-in")).not.toBeInTheDocument();
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
});

test("test sign-in is on only for exactly true", async () => {
  settings({ TEST_LOGIN: "yes" });
  render(await page());
  expect(screen.queryByLabelText("Name for test sign-in")).not.toBeInTheDocument();
});

test("an invalid SITE_URL leaves the links out", async () => {
  settings({ SITE_URL: "not a url" });
  render(await page());
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
});

async function testSignInFrom(searchParams: Record<string, string>) {
  settings({ TEST_LOGIN: "true" });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ access_token: "access" }), { status: 200 })),
  );
  render(await page(searchParams));
  fireEvent.change(screen.getByLabelText("Name for test sign-in"), { target: { value: "Maya" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in for testing" }));
}

test("after sign-in returns to the page of this app named in the address", async () => {
  await testSignInFrom({ next: "/saved" });
  await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/saved"));
});

test.each(["https://evil.example/feed", "//evil.example/feed"])(
  "after sign-in the return address %s leads to the start",
  async (next) => {
    await testSignInFrom({ next });
    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(replace).toHaveBeenCalledTimes(1);
  },
);

test("shows the signed-out message when the address says the session ended", async () => {
  settings({});
  render(await page({ next: "/saved", ended: "1" }));
  expect(screen.getByText("You were signed out. Sign in to continue")).toBeInTheDocument();
});

test("shows no signed-out message without it in the address", async () => {
  settings({});
  render(await page({ next: "/saved" }));
  expect(screen.queryByText(/You were signed out/)).not.toBeInTheDocument();
});
