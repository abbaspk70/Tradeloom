import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // @saas/contracts is an npm workspace package that ships TypeScript source
  transpilePackages: ["@saas/contracts"],
  // npm workspaces: dependencies are installed in the repo-root node_modules
  turbopack: {
    root: path.join(__dirname, ".."),
  },
};

export default nextConfig;
