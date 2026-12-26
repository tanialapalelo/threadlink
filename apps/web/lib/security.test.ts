import { expect, test } from "vitest";
import { contentSecurityPolicy } from "./security";

test("scripts need the nonce of the page, and nothing may frame it", () => {
  const policy = contentSecurityPolicy("abc", false);
  expect(policy).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic' https://accounts.google.com/gsi/client;");
  expect(policy).not.toContain("unsafe-eval");
  expect(policy).toContain("frame-ancestors 'none'");
  expect(policy).toContain("object-src 'none'");
});

test("development also allows its tools", () => {
  expect(contentSecurityPolicy("abc", true)).toContain("'unsafe-eval'");
});
