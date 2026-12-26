import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { longTime, shortTime } from "./when";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-23T12:00:00")); // a Wednesday
});
afterEach(() => vi.useRealTimers());

test.each([
  ["2026-12-23T11:59:30", "Now", "just now"],
  ["2026-12-23T12:00:20", "Now", "just now"], // a clock that is a little ahead
  ["2026-12-23T11:59:00", "1m", "a minute ago"],
  ["2026-12-23T11:15:00", "45m", "45 minutes ago"],
  ["2026-12-23T10:00:00", "2h", "2 hours ago"],
  ["2026-12-22T10:00:00", "Yesterday", "yesterday"],
  ["2026-12-20T10:00:00", "Sunday", "on 20 December"],
  ["2026-12-12T10:00:00", "12 Dec", "on 12 December"],
  ["2025-12-12T10:00:00", "12 Dec 2025", "on 12 December 2025"],
])("%s is %s in a row and %s in a sentence", (at, short, long) => {
  expect(shortTime(at)).toBe(short);
  expect(longTime(at)).toBe(long);
});
