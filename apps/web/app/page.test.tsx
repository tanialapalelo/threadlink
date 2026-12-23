import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import Home from "./page";

test("shows the product name", () => {
  render(<Home />);
  expect(screen.getByRole("heading", { name: "ThreadLink" })).toBeInTheDocument();
});
