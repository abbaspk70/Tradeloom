import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ApiTokenScope, TenantFeature } from '@tradeloom/contracts';
import type { TradeloomApi } from './api';
import { registerChatTools } from './chat-tools';
import { registerDraftTools } from './draft-tools';
import { registerEntityTools } from './entity-tools';
import { instructionsFor } from './instructions';
import { registerReadTools } from './read-tools';
import { registerServiceTools } from './service-tools';
import { registerTradeInTools } from './trade-in-tools';

export const SERVER_NAME = 'tradeloom';
export const SERVER_VERSION = '0.0.2';

/** Who the connector serves: the token's scopes and the shop's plan, when known */
export interface Caller {
  scopes?: readonly string[];
  features?: readonly TenantFeature[];
}

/**
 * The connector for one caller. It offers the tools of the parts of Tradeloom the shop's
 * plan has (catalog, store sync, trade-in, chat) and, of those, only the draft tools the
 * scopes allow (service drafts without price fields unless prices:draft is among them).
 * What is not known (an older gateway, a failed lookup) counts as allowed: the API
 * refuses anyway.
 */
export function createServer(
  api: TradeloomApi,
  caller: Caller = {},
): McpServer {
  const { scopes, features } = caller;
  const allows = (scope: ApiTokenScope) => !scopes || scopes.includes(scope);
  const has = (feature: TenantFeature) =>
    !features || features.includes(feature);
  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    { instructions: instructionsFor(features) },
  );
  registerReadTools(server, api, {
    catalog: has('catalog'),
    storeSync: has('store_sync'),
  });
  if (has('catalog')) {
    if (allows('pages:draft')) registerDraftTools(server, api);
    registerEntityTools(server, api, { draft: allows('entities:draft') });
    registerServiceTools(server, api, {
      draft: allows('services:draft'),
      prices: allows('prices:draft'),
    });
  }
  if (has('trade_in')) {
    registerTradeInTools(server, api, { draft: allows('tradein:draft') });
  }
  if (has('chat')) {
    registerChatTools(server, api, {
      draft: allows('chat:draft'),
      // A shop with the catalog answers from its real services, not this list
      services: !has('catalog'),
    });
  }
  return server;
}
