import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { t } from "./messages";

test("t returns the text for a key", () => {
  expect(t("nav.feed")).toBe("Feed");
});

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" || entry.name === ".next" ? [] : sourceFiles(path);
    return path.endsWith(".tsx") && !path.endsWith(".test.tsx") ? [path] : [];
  });
}

test("no component writes visible text in the markup", () => {
  const root = join(import.meta.dirname, "..");
  // With = or ; in it, it is code between an arrow and the next element.
  const literal = />\s*[A-Za-z][^<>{}=;]*</;
  for (const file of [...sourceFiles(join(root, "app")), ...sourceFiles(join(root, "components"))]) {
    expect(readFileSync(file, "utf8"), file).not.toMatch(literal);
  }
});
