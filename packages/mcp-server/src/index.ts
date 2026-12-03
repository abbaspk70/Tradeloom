import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { TradeloomApi } from './api';
import { readConfig } from './config';
import { createServer } from './server';

// stdout carries the protocol: messages for the person go to stderr, and never the token
try {
  const config = readConfig(process.env);
  const server = createServer(new TradeloomApi(config));
  await server.connect(new StdioServerTransport());
  console.error(`tradeloom-mcp: connected, API ${config.apiUrl}`);
} catch (error) {
  console.error(
    `tradeloom-mcp: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
}
