import path from "node:path";
import type { NextConfig } from "next";

// Security headers for every page (root CLAUDE.md → Standard Practice). The API answers
// with its own (helmet in the gateway); Caddy adds HSTS on the server (deploy/Caddyfile).
// A new host a page loads from goes into this policy in the same change.
const isDev = process.env.NODE_ENV !== "production";

// The API is the same origin on the server (/api); in development it is another port
function apiOrigin(): string | null {
  // The same fallback as src/lib/api/client.ts
  const url = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api";
  if (url.startsWith("/")) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

const contentSecurityPolicy = [
  "default-src 'self'",
  // Next.js puts its page data in inline scripts (a nonce would make every page dynamic);
  // the development server also evaluates code. No script from another host.
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  // Images come from the shop's data: Cloudinary, the store's CDN, any address in a page
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  // Files upload straight to Cloudinary (signed direct upload, docs/design/images.md)
  ["connect-src 'self' https://api.cloudinary.com", apiOrigin(), isDev ? "ws:" : null]
    .filter(Boolean)
    .join(" "),
  "frame-src 'self'",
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
  // The production image runs .next/standalone/tradeloom-frontend/server.js (tradeloom-frontend/Dockerfile);
  // tracing from the repo root takes the hoisted workspace dependencies along
  output: "standalone",
  outputFileTracingRoot: path.join(__dirname, ".."),
  // @tradeloom/contracts is an npm workspace package that ships TypeScript source
  transpilePackages: ["@tradeloom/contracts"],
  // npm workspaces: dependencies are installed in the repo-root node_modules
  turbopack: {
    root: path.join(__dirname, ".."),
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
