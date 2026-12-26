import { t } from "./messages";

const minute = 60_000;
const hour = 60 * minute;

// Whole days between two moments, by the calendar of this device.
function daysBetween(then: Date, now: Date): number {
  const midnight = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((midnight(now) - midnight(then)) / (24 * hour));
}

/** "3 November", with the year once it is not this one. */
export function day(date: Date, month: "long" | "short" = "long"): string {
  const year = date.getFullYear() === new Date().getFullYear() ? undefined : "numeric";
  return date.toLocaleDateString("en-GB", { day: "numeric", month, year });
}

/** For a row: "Now", "5m", "2h", "Yesterday", "Sunday", "12 Dec". */
export function shortTime(at: string): string {
  const then = new Date(at);
  const now = new Date();
  const passed = now.getTime() - then.getTime();
  if (passed < minute) return t("when.now");
  if (passed < hour) return t("when.minutes", { n: String(Math.floor(passed / minute)) });
  const days = daysBetween(then, now);
  if (days <= 0) return t("when.hours", { n: String(Math.floor(passed / hour)) });
  if (days === 1) return t("when.yesterday");
  if (days < 7) return then.toLocaleDateString("en-GB", { weekday: "long" });
  return day(then, "short");
}

/** Inside a sentence: "just now", "2 hours ago", "yesterday", "on 12 December". */
export function longTime(at: string): string {
  const then = new Date(at);
  const now = new Date();
  const passed = now.getTime() - then.getTime();
  if (passed < minute) return t("when.long.now");
  if (passed < hour) return count("when.long.minute", Math.floor(passed / minute));
  const days = daysBetween(then, now);
  if (days <= 0) return count("when.long.hour", Math.floor(passed / hour));
  if (days === 1) return t("when.long.yesterday");
  return t("when.long.day", { date: day(then) });
}

function count(key: "when.long.minute" | "when.long.hour", n: number): string {
  return n === 1 ? t(`${key}.one`) : t(`${key}s`, { n: String(n) });
}
