import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { SettingRow } from "./setting-row";
import { Switch } from "./switch";

test("a switch reports and toggles its state", () => {
  const onChange = vi.fn();
  render(<Switch label="New links" checked={false} onChange={onChange} />);
  const s = screen.getByRole("switch", { name: "New links" });
  expect(s).toHaveAttribute("aria-checked", "false");
  fireEvent.click(s);
  expect(onChange).toHaveBeenCalledWith(true);
});

test("a setting row shows its title, hint and control", () => {
  render(<SettingRow title="New links" hint="Tell me" control={<Switch label="New links" checked onChange={() => {}} />} />);
  expect(screen.getByText("Tell me")).toBeInTheDocument();
  expect(screen.getByRole("switch", { name: "New links" })).toBeChecked();
});
