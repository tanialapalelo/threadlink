import { expect, test } from "vitest";
import nextConfig from "./next.config";

test("forwards /api to the API without the prefix", async () => {
  expect(await nextConfig.rewrites?.()).toEqual([
    { source: "/api/:path*", destination: "http://localhost:8080/:path*" },
  ]);
});

test("builds a standalone server", () => {
  expect(nextConfig.output).toBe("standalone");
});

test("does not let next dev write AGENTS.md into the repo", () => {
  expect(nextConfig.agentRules).toBe(false);
  expect(nextConfig.experimental?.agentUpgrade).toBe(false);
});
