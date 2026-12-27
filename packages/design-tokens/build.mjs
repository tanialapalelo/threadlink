// Turns tokens.json into the Tailwind v4 theme the web app imports.
// Run: node packages/design-tokens/build.mjs   (writes apps/web/app/tokens.css)
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = (file) => fileURLToPath(new URL(file, import.meta.url));

export function buildCss(tokens) {
  const lines = [];
  for (const [name, value] of Object.entries(tokens.color)) {
    lines.push(`  --color-${name}: ${value};`);
  }
  for (const [name, stack] of Object.entries(tokens.font)) {
    lines.push(`  --font-${name}: ${stack.join(", ")};`);
  }
  for (const [name, { size, lineHeight }] of Object.entries(tokens.text)) {
    lines.push(`  --text-${name}: ${size};`);
    lines.push(`  --text-${name}--line-height: ${lineHeight};`);
  }
  for (const [name, value] of Object.entries(tokens.radius)) {
    lines.push(`  --radius-${name}: ${value};`);
  }
  for (const [name, value] of Object.entries(tokens.breakpoint)) {
    lines.push(`  --breakpoint-${name}: ${value};`);
  }
  lines.push(`  --spacing: ${tokens.spacing};`);
  return [
    "/* Generated from packages/design-tokens/tokens.json. Do not edit by hand. */",
    "@theme {",
    ...lines,
    "}",
    "",
  ].join("\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const tokens = JSON.parse(readFileSync(here("tokens.json"), "utf8"));
  writeFileSync(here("../../apps/web/app/tokens.css"), buildCss(tokens));
}
