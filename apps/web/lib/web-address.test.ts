import { expect, test } from "vitest";
import { appName, findAddress, firstAddress, isWebAddress } from "./web-address";

test.each([
  ["https://example.com/a", "https://example.com/a"],
  ["Look at this https://example.com/a. Nice!", "https://example.com/a"],
  ["(see https://example.com/a)", "https://example.com/a"],
  ["https://en.wikipedia.org/wiki/Kyoto_(city)", "https://en.wikipedia.org/wiki/Kyoto_(city)"],
  ["  youtube.com/watch?v=1 ", "https://youtube.com/watch?v=1"],
  ["hello", null],
  ["maya@example.com", null],
  ["javascript:alert(1)", null],
  ["", null],
])("finds the address in %j", (text, address) => {
  expect(findAddress(text)).toBe(address);
});

test("the first text with an address wins", () => {
  expect(firstAddress([null, "Watch https://a.example/1", "https://b.example"])).toBe("https://a.example/1");
  expect(firstAddress([null, "nothing"])).toBeNull();
});

test("names the apps people know, also on their mobile sites", () => {
  expect(appName("m.youtube.com")).toBe("YouTube");
  expect(appName("youtube.com.evil.example")).toBeNull();
});

test("only web addresses can be opened", () => {
  expect(isWebAddress("HTTPS://example.com")).toBe(true);
  expect(isWebAddress("javascript:alert(1)//https://example.com")).toBe(false);
});
