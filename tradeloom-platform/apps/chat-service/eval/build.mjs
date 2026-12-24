// Bundles the answer test into one file for the server's chat-service container: our own
// code (@app/shared, @tradeloom/contracts, chat-service) is bundled, every npm package
// stays external and is taken from the container's node_modules.
import { build } from 'esbuild';

const ours = /^(\.|\/|@app\/|@tradeloom\/)/;

await build({
  entryPoints: [new URL('./run-eval.ts', import.meta.url).pathname],
  outfile: new URL('./dist/run-eval.cjs', import.meta.url).pathname,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  tsconfig: new URL('../../../tsconfig.json', import.meta.url).pathname,
  logLevel: 'warning',
  plugins: [
    {
      name: 'npm-packages-external',
      setup(b) {
        b.onResolve({ filter: /.*/ }, (resolved) =>
          ours.test(resolved.path)
            ? undefined
            : { path: resolved.path, external: true },
        );
      },
    },
  ],
});
console.log('eval/dist/run-eval.cjs');
