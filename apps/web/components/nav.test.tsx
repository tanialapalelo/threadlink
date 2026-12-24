import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { Nav } from "./nav";

const pathname = vi.hoisted(() => ({ current: "/feed" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.current }));

test("has Feed, Saved and Pair links from the message file", () => {
  render(<Nav />);
  expect(screen.getByRole("link", { name: "Feed" })).toHaveAttribute("href", "/feed");
  expect(screen.getByRole("link", { name: "Saved" })).toHaveAttribute("href", "/saved");
  expect(screen.getByRole("link", { name: "Pair" })).toHaveAttribute("href", "/space");
});

test.each([
  ["/feed", "Feed"],
  ["/saved", "Saved"],
  ["/space", "Pair"],
])("on %s only %s is marked as current", (path, name) => {
  pathname.current = path;
  render(<Nav />);
  const current = screen.getAllByRole("link").filter((l) => l.getAttribute("aria-current") === "page");
  expect(current.map((l) => l.textContent)).toEqual([name]);
});

test("each tab is at least 44px in both directions and shows keyboard focus", () => {
  render(<Nav />);
  for (const link of screen.getAllByRole("link")) {
    expect(link).toHaveClass("min-h-14", "min-w-11", "min-[900px]:min-h-11");
    expect(link).toHaveClass("focus-visible:outline-2", "focus-visible:outline-ink");
  }
});
