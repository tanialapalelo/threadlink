import type { NextConfig } from "next";

// Read when Next.js builds, not when it starts.
const apiURL = process.env.API_INTERNAL_URL ?? "http://localhost:8080";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // Instructions for agents live in the repo's own docs.
  agentRules: false,
  experimental: { agentUpgrade: false },
  async rewrites() {
    // In production the reverse proxy does this before Next.js is reached.
    return [{ source: "/api/:path*", destination: `${apiURL}/:path*` }];
  },
};

export default nextConfig;
