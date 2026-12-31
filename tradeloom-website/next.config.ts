import path from "node:path";
import type { NextConfig } from "next";

// The public website (docs/design/go-to-market.md → M1).
//
// WEBSITE_BASE_PATH (build time): the path the site is served under. The review copy on the
// server is /preview on the app's address (deploy/Caddyfile, which also marks it noindex);
// empty on the site's own domain later.
const basePath = process.env.WEBSITE_BASE_PATH || "";

// Security headers (root CLAUDE.md → Standard Practice). The Content-Security-Policy, with a
// nonce per request, comes from src/proxy.ts; these are the rest.
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

const nextConfig: NextConfig = {
  basePath,
  // The image runs .next/standalone/tradeloom-website/server.js (tradeloom-website/Dockerfile);
  // tracing from the repo root takes the hoisted workspace dependencies along
  output: "standalone",
  outputFileTracingRoot: path.join(__dirname, ".."),
  // @tradeloom/contracts and @tradeloom/brand are npm workspace packages that ship TypeScript source
  transpilePackages: ["@tradeloom/contracts", "@tradeloom/brand"],
  turbopack: {
    root: path.join(__dirname, ".."),
  },
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
