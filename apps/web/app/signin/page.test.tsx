import { render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import SignInPage from "./page";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));

afterEach(() => {
  vi.unstubAllEnvs();
  delete window.google;
  document.querySelectorAll("script").forEach((s) => s.remove());
});

function settings(env: Record<string, string>) {
  for (const name of ["GOOGLE_CLIENT_ID", "SITE_URL", "TEST_LOGIN"]) vi.stubEnv(name, env[name] ?? "");
}

test("reads the settings when the page is requested", () => {
  settings({ GOOGLE_CLIENT_ID: "client.example", SITE_URL: "https://site.example", TEST_LOGIN: "true" });
  render(SignInPage());
  expect(document.querySelector('script[src="https://accounts.google.com/gsi/client"]')).not.toBeNull();
  expect(screen.getByLabelText("Name for test sign-in")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "https://site.example/privacy");
});

test("without settings: no Google button, no test field, no links", () => {
  settings({});
  render(SignInPage());
  expect(screen.getByText("Google sign-in isn’t set up here.")).toBeInTheDocument();
  expect(document.querySelector("script")).toBeNull();
  expect(screen.queryByLabelText("Name for test sign-in")).not.toBeInTheDocument();
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
});

test("test sign-in is on only for exactly true", () => {
  settings({ TEST_LOGIN: "yes" });
  render(SignInPage());
  expect(screen.queryByLabelText("Name for test sign-in")).not.toBeInTheDocument();
});

test("an invalid SITE_URL leaves the links out", () => {
  settings({ SITE_URL: "not a url" });
  render(SignInPage());
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
});
