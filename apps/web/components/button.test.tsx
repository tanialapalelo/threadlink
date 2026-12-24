import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { Button } from "./button";
import { TextField } from "./text-field";

test("a button is a real button, 44px tall, with a focus ring", () => {
  render(<Button>Send</Button>);
  const b = screen.getByRole("button", { name: "Send" });
  expect(b).toHaveAttribute("type", "button");
  expect(b).toHaveClass("min-h-11", "focus-visible:outline-2");
});

test("a disabled button keeps its label", () => {
  render(<Button disabled>Continue</Button>);
  expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
});

test("a text field has a label and says what went wrong under it", () => {
  render(<TextField label="Space name" error="That name is too long" />);
  const input = screen.getByLabelText("Space name");
  expect(input).toHaveAttribute("aria-invalid", "true");
  expect(input).toHaveAccessibleDescription("That name is too long");
});

test("a field without a problem is not marked invalid", () => {
  render(<TextField label="Space name" />);
  expect(screen.getByLabelText("Space name")).not.toHaveAttribute("aria-invalid");
});
