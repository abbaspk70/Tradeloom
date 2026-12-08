import { createHostedApp } from './app';
import { readHostedConfig } from './config';

// The hosted connector's entry (dist/http.mjs, the mcp-server container)
try {
  const config = readHostedConfig(process.env);
  createHostedApp(config).listen(config.port, () => {
    console.error(
      `tradeloom-mcp: hosted on port ${config.port}, ${config.publicUrl}/mcp, API ${config.apiUrl}`,
    );
  });
} catch (error) {
  console.error(
    `tradeloom-mcp: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
}
