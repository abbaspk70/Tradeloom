import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { TradeloomApi } from './api';
import { registerDraftTools } from './draft-tools';
import { INSTRUCTIONS } from './instructions';
import { registerReadTools } from './read-tools';
import { registerServiceTools } from './service-tools';

export const SERVER_NAME = 'tradeloom';
export const SERVER_VERSION = '0.0.1';

export function createServer(api: TradeloomApi): McpServer {
  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    { instructions: INSTRUCTIONS },
  );
  registerReadTools(server, api);
  registerDraftTools(server, api);
  registerServiceTools(server, api);
  return server;
}
