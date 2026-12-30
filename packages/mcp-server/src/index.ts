import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { OAuthTokenInfoSchema } from '@tradeloom/contracts';
import { TradeloomApi } from './api';
import { readConfig } from './config';
import { createServer } from './server';
import type { Caller } from './server';

/** The token's scopes and the shop's plan; unknown when the lookup fails (the API refuses anyway) */
async function callerOf(api: TradeloomApi): Promise<Caller> {
  try {
    const info = await api.get(OAuthTokenInfoSchema, '/oauth/token-info');
    return { scopes: info.scopes, features: info.features };
  } catch (error) {
    console.error(
      `tradeloom-mcp: could not read the token's scopes and plan, offering every tool: ${error instanceof Error ? error.message : String(error)}`,
    );
    return {};
  }
}

// stdout carries the protocol: messages for the person go to stderr, and never the token
try {
  const config = readConfig(process.env);
  const api = new TradeloomApi(config);
  const server = createServer(api, await callerOf(api));
  await server.connect(new StdioServerTransport());
  console.error(`tradeloom-mcp: connected, API ${config.apiUrl}`);
} catch (error) {
  console.error(
    `tradeloom-mcp: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
}
