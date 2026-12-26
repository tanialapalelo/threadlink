import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { expect, test } from "vitest";
import { splitTags, TagField } from "./tag-field";

test("splits on commas and keeps each tag once", () => {
  expect(splitTags(" travel,  slow   food , Travel,, ")).toEqual(["travel", "slow food"]);
});

function Field() {
  const [value, setValue] = useState("");
  return <TagField value={value} onChange={setValue} used={["travel", "food", "kyoto"]} />;
}

test("a tap adds a tag used before, in place of what was half typed", () => {
  render(<Field />);
  const input = screen.getByLabelText("Tags");
  fireEvent.click(screen.getByRole("button", { name: "food" }));
  expect(input).toHaveValue("food, ");
  expect(screen.queryByRole("button", { name: "food" })).not.toBeInTheDocument();

  fireEvent.change(input, { target: { value: "food, tra" } });
  fireEvent.click(screen.getByRole("button", { name: "travel" }));
  expect(input).toHaveValue("food, travel, ");
});
