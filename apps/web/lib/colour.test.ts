import { expect, test } from "vitest";
import { colourAmong, colourOf } from "./colour";

test("the same ID always has the same colour", () => {
  expect(colourOf("u1")).toBe(colourOf("u1"));
  expect(colourOf("u1")).toMatch(/^bg-person-[1-8]$/);
});

test("the first people of a space all look different, in any order", () => {
  const people = ["a", "b", "c", "d", "e", "f", "g", "h"].map((id) => ({ id, name: id, you: false, owner: false, joined_at: "2026-11-03T12:00:00Z" }));
  const colours = people.map((p) => colourAmong(people, p.id));
  expect(new Set(colours).size).toBe(8);
});
