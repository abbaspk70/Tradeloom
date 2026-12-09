import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ApiTokenScope } from '@tradeloom/contracts';
import type { TradeloomApi } from './api';
import { registerDraftTools } from './draft-tools';
import { registerEntityTools } from './entity-tools';
import { INSTRUCTIONS } from './instructions';
import { registerReadTools } from './read-tools';
import { registerServiceTools } from './service-tools';
import { registerTradeInTools } from './trade-in-tools';

export const SERVER_NAME = 'tradeloom';
export const SERVER_VERSION = '0.0.1';

/**
 * The connector for one caller. With the caller's scopes known (hosted: the token's),
 * it offers only the draft tools they allow, and service drafts without price fields
 * unless prices:draft is among them; without (stdio), every tool and the API refuses.
 */
export function createServer(
  api: TradeloomApi,
  scopes?: readonly string[],
): McpServer {
  const allows = (scope: ApiTokenScope) => !scopes || scopes.includes(scope);
  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    { instructions: INSTRUCTIONS },
  );
  registerReadTools(server, api);
  if (allows('pages:draft')) registerDraftTools(server, api);
  registerEntityTools(server, api, { draft: allows('entities:draft') });
  registerServiceTools(server, api, {
    draft: allows('services:draft'),
    prices: allows('prices:draft'),
  });
  registerTradeInTools(server, api, { draft: allows('tradein:draft') });
  return server;
}
