// Bundles the connector into one file Node runs directly (stdio: dist/index.mjs;
// hosted: dist/http.mjs). @tradeloom/contracts ships
// TypeScript source, so it is bundled; the SDK and zod stay in node_modules.
import { build } from 'esbuild';

await build({
  entryPoints: ['src/index.ts'],
  outfile: 'dist/index.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external: ['@modelcontextprotocol/sdk', 'zod'],
  banner: { js: '#!/usr/bin/env node' },
  logLevel: 'info',
});

// The hosted connector runs in its own container with nothing but Node: everything is
// bundled (express and the SDK are CommonJS, hence require() for them)
await build({
  entryPoints: ['src/hosted/http.ts'],
  outfile: 'dist/http.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
  logLevel: 'info',
});
