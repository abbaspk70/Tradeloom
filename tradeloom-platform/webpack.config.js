const path = require('path');
const nodeExternals = require('webpack-node-externals');

// npm workspaces hoist dependencies to the repo-root node_modules. Nest's default
// externals only read ./node_modules, so without this every dependency would be
// bundled. Our own workspace packages (@tradeloom/*) ship TypeScript source, so they
// are bundled and compiled instead of required at runtime.
module.exports = (options) => ({
  ...options,
  externals: [
    nodeExternals({
      additionalModuleDirs: [path.resolve(__dirname, '../node_modules')],
      allowlist: [/^@tradeloom\//],
    }),
  ],
});
