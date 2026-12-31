import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { buildCss } from "../../../packages/design-tokens/build.mjs";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

test("tokens.css is what the script makes from tokens.json", () => {
  const tokens = JSON.parse(read("../../../packages/design-tokens/tokens.json"));
  expect(read("./tokens.css")).toBe(buildCss(tokens));
});

test("tokens.css holds the colors from the design", () => {
  const css = read("./tokens.css");
  expect(css).toContain("--color-muted: #5B6878;");
  expect(css).toContain("--color-hit: #FFE8A3;");
  expect(css).toContain("--color-scrim: rgba(17, 38, 60, 0.45);");
});

test("text uses Geist, and a computer starts at 900px", () => {
  const css = read("./tokens.css");
  expect(css).toContain("--font-sans: var(--font-geist)");
  expect(css).toContain("--breakpoint-desk: 900px;");
});

// The ratio of WCAG 2.2 between two colors such as "#FFFFFF".
function contrast(a: string, b: string): number {
  const light = (hex: string) => {
    const [r, g, blue] = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * blue;
  };
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

const { color } = JSON.parse(read("../../../packages/design-tokens/tokens.json")) as { color: Record<string, string> };

test.each([
  ["ink", "bg"], ["ink", "soft"], ["ink", "hit"], ["ink", "accent-soft"],
  ["muted", "bg"], ["muted", "soft"], ["muted", "accent-soft"], ["muted", "disabled"],
  ["accent-ink", "bg"], ["accent-ink", "soft"], ["accent-ink", "accent-soft"],
  ["bg", "accent"], ["bg", "accent-strong"], ["bg", "danger"], ["danger", "bg"],
  ["side-text", "side"], ["side-muted", "side"],
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ["bg", `person-${n}`]),
])("%s on %s can be read", (text, under) => {
  expect(contrast(color[text], color[under])).toBeGreaterThanOrEqual(4.5);
});
