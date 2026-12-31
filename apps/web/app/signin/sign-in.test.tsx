import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { SignIn } from "./sign-in";

const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));

type Credential = { credential: string };

// A stand-in for Google Identity Services: records what the page asks of it.
function fakeGoogle() {
  const google = {
    callback: null as ((r: Credential) => void) | null,
    clientId: "",
    buttonOptions: null as Record<string, unknown> | null,
    accounts: {
      id: {
        initialize: (opts: { client_id: string; callback: (r: Credential) => void }) => {
          google.clientId = opts.client_id;
          google.callback = opts.callback;
        },
        renderButton: (el: HTMLElement, opts: Record<string, unknown>) => {
          google.buttonOptions = opts;
          el.dataset.googleButton = "yes";
        },
      },
    },
  };
  window.google = google;
  return google;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(async () => json(200, { access_token: "access" }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  // Unmount first: unmounting runs effects still pending, which can add
  // Google's script again after it was removed.
  cleanup();
  vi.unstubAllGlobals();
  delete window.google;
  document.querySelectorAll("script").forEach((s) => s.remove());
  replace.mockReset();
});

test("shows the heading and the line", () => {
  render(<SignIn googleClientId={null} siteUrl={null} testLogin={false} next="/spaces/s1" signedOut={false} />);
  expect(
    screen.getByRole("heading", { name: "One place for the links your people send" }),
  ).toBeInTheDocument();
  expect(screen.getByText("A shared space for your partner, family, friends or team. Every link keeps the reason it was sent.")).toBeInTheDocument();
});

test("renders Google's own button with the client ID", async () => {
  const google = fakeGoogle();
  const { container } = render(<SignIn googleClientId="client.example" siteUrl={null} testLogin={false} next="/spaces/s1" signedOut={false} />);

  await vi.waitFor(() => expect(google.buttonOptions).not.toBeNull());
  expect(google.clientId).toBe("client.example");
  expect(google.buttonOptions).toMatchObject({ theme: "filled_blue", text: "continue_with" });
  expect(container.querySelector("[data-google-button]")).not.toBeNull();
});

test("posts Google's ID token with the web client header, then goes to /spaces/s1", async () => {
  const google = fakeGoogle();
  render(<SignIn googleClientId="client.example" siteUrl={null} testLogin={false} next="/spaces/s1" signedOut={false} />);
  await vi.waitFor(() => expect(google.callback).not.toBeNull());

  await act(async () => google.callback?.({ credential: "google-id-token" }));

  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  expect(url).toBe("/api/auth/google");
  expect(init.method).toBe("POST");
  expect(new Headers(init.headers).get("X-ThreadLink-Client")).toBe("web");
  expect(JSON.parse(String(init.body))).toEqual({ id_token: "google-id-token" });
  await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/spaces/s1"));
});

test("a refused Google sign-in shows one sentence and stays", async () => {
  fetchMock.mockResolvedValue(json(401, { error: "invalid_google_token" }));
  const google = fakeGoogle();
  render(<SignIn googleClientId="client.example" siteUrl={null} testLogin={false} next="/spaces/s1" signedOut={false} />);
  await vi.waitFor(() => expect(google.callback).not.toBeNull());

  await act(async () => google.callback?.({ credential: "bad" }));

  expect(await screen.findByText("Sign-in didn’t work. Try again.")).toBeInTheDocument();
  expect(replace).not.toHaveBeenCalled();
});

test("a Google script that doesn't load shows one sentence", async () => {
  render(<SignIn googleClientId="client.example" siteUrl={null} testLogin={false} next="/spaces/s1" signedOut={false} />);
  const script = document.querySelector<HTMLScriptElement>('script[src="https://accounts.google.com/gsi/client"]');
  expect(script).not.toBeNull();

  act(() => {
    script?.dispatchEvent(new Event("error"));
  });

  expect(
    await screen.findByText("Google sign-in didn’t load. Check your connection and reload the page."),
  ).toBeInTheDocument();
});

test("without a client ID: says Google isn't set up, and loads no Google button", () => {
  render(<SignIn googleClientId={null} siteUrl={null} testLogin={false} next="/spaces/s1" signedOut={false} />);
  expect(screen.getByText("Google sign-in isn’t set up here.")).toBeInTheDocument();
  expect(document.querySelector('script[src*="accounts.google.com"]')).toBeNull();
});

test("the test field is absent unless test sign-in is on", () => {
  render(<SignIn googleClientId={null} siteUrl={null} testLogin={false} next="/spaces/s1" signedOut={false} />);
  expect(screen.queryByLabelText("Name for test sign-in")).not.toBeInTheDocument();
});

test("test sign-in posts the name, then goes to /spaces/s1", async () => {
  render(<SignIn googleClientId={null} siteUrl={null} testLogin={true} next="/spaces/s1" signedOut={false} />);

  fireEvent.change(screen.getByLabelText("Name for test sign-in"), { target: { value: "Maya" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in for testing" }));

  await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/spaces/s1"));
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  expect(url).toBe("/api/auth/test-login");
  expect(JSON.parse(String(init.body))).toEqual({ name: "Maya" });
});

test("a failed test sign-in shows one sentence", async () => {
  fetchMock.mockResolvedValue(json(500, {}));
  render(<SignIn googleClientId={null} siteUrl={null} testLogin={true} next="/spaces/s1" signedOut={false} />);

  fireEvent.change(screen.getByLabelText("Name for test sign-in"), { target: { value: "Maya" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in for testing" }));

  expect(await screen.findByText("Sign-in didn’t work. Try again.")).toBeInTheDocument();
  expect(replace).not.toHaveBeenCalled();
});

test("links to the privacy page and the terms on SITE_URL", () => {
  render(<SignIn googleClientId={null} siteUrl="https://site.example" testLogin={false} next="/spaces/s1" signedOut={false} />);
  expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "https://site.example/privacy");
  expect(screen.getByRole("link", { name: "Terms" })).toHaveAttribute("href", "https://site.example/terms");
});

test("after Google sign-in goes back to the page the person came from", async () => {
  const google = fakeGoogle();
  render(<SignIn googleClientId="client.example" siteUrl={null} testLogin={false} next="/saved" signedOut={false} />);
  await vi.waitFor(() => expect(google.callback).not.toBeNull());

  await act(async () => google.callback?.({ credential: "google-id-token" }));

  await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/saved"));
});

test("after test sign-in goes back to the page the person came from", async () => {
  render(<SignIn googleClientId={null} siteUrl={null} testLogin={true} next="/account" signedOut={false} />);

  fireEvent.change(screen.getByLabelText("Name for test sign-in"), { target: { value: "Maya" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in for testing" }));

  await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/account"));
});

test("says the person was signed out when the session ended", () => {
  render(<SignIn googleClientId={null} siteUrl={null} testLogin={false} next="/spaces/s1" signedOut={true} />);
  expect(screen.getByRole("status")).toHaveTextContent("You were signed out. Sign in to continue");
});

test("says nothing about signing out on a first visit", () => {
  render(<SignIn googleClientId={null} siteUrl={null} testLogin={false} next="/spaces/s1" signedOut={false} />);
  expect(screen.queryByText(/You were signed out/)).not.toBeInTheDocument();
});

test("no privacy or terms links without SITE_URL", () => {
  render(<SignIn googleClientId={null} siteUrl={null} testLogin={false} next="/spaces/s1" signedOut={false} />);
  expect(screen.queryByRole("link", { name: "Privacy" })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Terms" })).not.toBeInTheDocument();
});
