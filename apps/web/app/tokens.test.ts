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
  expect(css).toContain("--color-muted: #6B6559;");
  expect(css).toContain("--color-hit: #F0DFC0;");
  expect(css).toContain("--color-scrim: rgba(32, 29, 24, 0.35);");
});

test("titles use Fraunces and other text uses Instrument Sans", () => {
  const css = read("./tokens.css");
  expect(css).toContain("--font-serif: var(--font-fraunces)");
  expect(css).toContain("--font-sans: var(--font-instrument-sans)");
});
