// Bundles the connector into one file Node runs directly. @tradeloom/contracts ships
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
