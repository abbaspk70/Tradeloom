import type { NextConfig } from "next";

// The public website (docs/design/go-to-market.md → M1). Security headers and the Docker
// image come with its deploy (still open there).
const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
};

export default nextConfig;
