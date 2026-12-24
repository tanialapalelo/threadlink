import { render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import PartsPage from "./page";

const notFound = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
);
vi.mock("next/navigation", () => ({ notFound }));

afterEach(() => vi.unstubAllEnvs());

test("is a 404 unless SHOW_PARTS is true", () => {
  vi.stubEnv("SHOW_PARTS", "");
  expect(() => PartsPage()).toThrow("NEXT_NOT_FOUND");
  vi.stubEnv("SHOW_PARTS", "false");
  expect(() => PartsPage()).toThrow("NEXT_NOT_FOUND");
});

test("shows every part when SHOW_PARTS is true", () => {
  vi.stubEnv("SHOW_PARTS", "true");
  render(PartsPage());
  for (const name of ["Sheet", "Buttons and field", "Banners", "Switches", "Loading", "Server problem"]) {
    expect(screen.getByRole("heading", { name })).toBeInTheDocument();
  }
});
