import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Banner } from "./banner";
import { LoadingFeed } from "./loading";
import { OfflineBanner } from "./offline-banner";
import { ServerProblem } from "./server-problem";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test("loading placeholders appear only after 300 ms", () => {
  render(<LoadingFeed />);
  expect(screen.queryByRole("status")).toBeNull();
  act(() => vi.advanceTimersByTime(299));
  expect(screen.queryByRole("status")).toBeNull();
  act(() => vi.advanceTimersByTime(1));
  expect(screen.getByRole("status", { name: "Loading" })).toBeInTheDocument();
});

test("placeholders only pulse when motion is allowed", () => {
  render(<LoadingFeed />);
  act(() => vi.advanceTimersByTime(300));
  const shapes = screen.getByRole("status").querySelectorAll("[data-shape]");
  expect(shapes.length).toBeGreaterThan(0);
  for (const s of shapes) {
    expect(s).toHaveClass("motion-safe:animate-pulse");
    expect(s).not.toHaveClass("animate-pulse");
  }
});

test("the banner shows its text", () => {
  render(<Banner>Couldn’t check for new links</Banner>);
  expect(screen.getByText("Couldn’t check for new links")).toBeInTheDocument();
});

test("the offline banner follows the connection", () => {
  const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  render(<OfflineBanner />);
  expect(screen.queryByText(/You’re offline/)).toBeNull();
  online.mockReturnValue(false);
  act(() => {
    window.dispatchEvent(new Event("offline"));
  });
  expect(screen.getByRole("status")).toHaveTextContent("You’re offline. New links appear when you’re connected again.");
  online.mockReturnValue(true);
  act(() => {
    window.dispatchEvent(new Event("online"));
  });
  expect(screen.queryByText(/You’re offline/)).toBeNull();
});

test("the server problem screen retries and shows no code", () => {
  const retry = vi.fn();
  const { container } = render(<ServerProblem onRetry={retry} />);
  expect(screen.getByRole("heading", { name: "Your links didn’t load" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(retry).toHaveBeenCalledTimes(1);
  expect(container.textContent).not.toMatch(/\d{3}/);
});
