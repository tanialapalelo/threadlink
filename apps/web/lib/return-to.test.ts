import { expect, test } from "vitest";
import { returnTo, signInAddress } from "./return-to";

test.each([
  ["/spaces/s1", "/spaces/s1"],
  ["/saved", "/saved"],
  ["/spaces/s1?tab=1#top", "/spaces/s1?tab=1#top"],
])("keeps the page %s of this app", (next, want) => {
  expect(returnTo(next)).toBe(want);
});

test.each([
  ["an address on another site", "https://evil.example/feed"],
  ["an address without a scheme", "//evil.example/feed"],
  ["a backslash that browsers read as a slash", "/\\evil.example"],
  ["a dot segment before a double slash", "/.//evil.example"],
  ["a parent segment before a double slash", "/..//evil.example"],
  ["an encoded dot segment before a double slash", "/%2e//evil.example"],
  ["a script","javascript:alert(1)"],
  ["a relative path", "feed"],
  ["the API", "/api/auth/logout"],
  ["the sign-in page itself", "/signin?next=/feed"],
  ["nothing", undefined],
  ["an empty value", ""],
  ["a repeated parameter", ["/feed", "/saved"]],
])("%s leads to the start", (_, next) => {
  expect(returnTo(next)).toBe("/");
});

test("the sign-in address carries the page and whether the session ended", () => {
  expect(signInAddress("/saved")).toBe("/signin?next=%2Fsaved");
  expect(signInAddress("/spaces/s1?a=1", { ended: true })).toBe("/signin?next=%2Fspaces%2Fs1%3Fa%3D1&ended=1");
});
