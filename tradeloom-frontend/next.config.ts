import path from "node:path";
import type { NextConfig } from "next";

// Security headers for every response (root CLAUDE.md → Standard Practice). The pages'
// Content-Security-Policy has a nonce per request, so src/proxy.ts sends it
// (src/lib/content-security-policy.ts). The API answers with its own (helmet in the gateway);
// Caddy adds HSTS on the server (deploy/Caddyfile).
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

const nextConfig: NextConfig = {
  // The production image runs .next/standalone/tradeloom-frontend/server.js (tradeloom-frontend/Dockerfile);
  // tracing from the repo root takes the hoisted workspace dependencies along
  output: "standalone",
  outputFileTracingRoot: path.join(__dirname, ".."),
  // @tradeloom/contracts and @tradeloom/brand are npm workspace packages that ship TypeScript source
  transpilePackages: ["@tradeloom/contracts", "@tradeloom/brand"],
  // npm workspaces: dependencies are installed in the repo-root node_modules
  turbopack: {
    root: path.join(__dirname, ".."),
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
