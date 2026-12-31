import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { Switch } from "./switch";

test("a switch reports and toggles its state", () => {
  const onChange = vi.fn();
  render(<Switch label="New links" checked={false} onChange={onChange} />);
  const s = screen.getByRole("switch", { name: "New links" });
  expect(s).toHaveAttribute("aria-checked", "false");
  fireEvent.click(s);
  expect(onChange).toHaveBeenCalledWith(true);
});
