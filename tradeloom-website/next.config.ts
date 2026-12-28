import path from "node:path";
import type { NextConfig } from "next";

// The public website (docs/design/go-to-market.md → M1).
//
// WEBSITE_BASE_PATH (build time): the path the site is served under. The review copy on the
// server is /preview on the app's address (deploy/Caddyfile, which also marks it noindex);
// empty on the site's own domain later.
const basePath = process.env.WEBSITE_BASE_PATH || "";

// Security headers (root CLAUDE.md → Standard Practice). The pages are built ahead, so a nonce
// per request is not possible: Next.js's inline scripts need 'unsafe-inline' (no data is ever
// put into these pages, which carry only our own texts and the plans' prices). Our own chat's
// script comes from the app (NEXT_PUBLIC_APP_URL); a nonce or hashes are decided before launch
// (go-to-market.md → M1, still open).
const appOrigin = new URL(process.env.NEXT_PUBLIC_APP_URL || "https://tradeloom.srv1136771.hstgr.cloud").origin;
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${appOrigin}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "font-src 'self' data:",
  `connect-src 'self' ${appOrigin}`,
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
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
  // @tradeloom/contracts is an npm workspace package that ships TypeScript source
  transpilePackages: ["@tradeloom/contracts"],
  turbopack: {
    root: path.join(__dirname, ".."),
  },
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
