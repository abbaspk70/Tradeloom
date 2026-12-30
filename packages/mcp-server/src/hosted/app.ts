import express from 'express';
import type { RequestHandler } from 'express';
import {
  getOAuthProtectedResourceMetadataUrl,
  mcpAuthRouter,
} from '@modelcontextprotocol/sdk/server/auth/router.js';
import { requireBearerAuth } from '@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { API_TOKEN_SCOPES, TenantFeatureSchema } from '@tradeloom/contracts';
import type { TenantFeature } from '@tradeloom/contracts';
import { TradeloomApi } from '../api';
import { createServer } from '../server';
import { requestIp, TradeloomOAuthProvider } from './oauth-provider';

export interface HostedConfig {
  /** The gateway's API root inside the server's network, e.g. http://api-gateway:4000/api */
  apiUrl: string;
  /** The public address Claude reaches; the MCP endpoint is `<publicUrl>/mcp` */
  publicUrl: string;
  /** Tradeloom's own address (the consent page); the same as publicUrl on the server */
  appUrl: string;
  /** Proxies in front of the connector (Caddy: 1), so req.ip is the client's */
  trustProxy: number;
  fetchImpl?: typeof fetch;
}

/**
 * The hosted connector (docs/design/content-agent.md 4a): OAuth endpoints at the root
 * (as MCP clients look for them) and the MCP endpoint at /mcp. Stateless: every
 * request builds a server for the caller's token, so one person's request never
 * sees another's token.
 */
export function createHostedApp(config: HostedConfig) {
  const provider = new TradeloomOAuthProvider({
    apiUrl: config.apiUrl,
    appUrl: config.appUrl,
    fetchImpl: config.fetchImpl,
  });
  const mcpUrl = new URL('/mcp', config.publicUrl);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);

  // The client's IP travels with the request to the gateway's rate limits
  app.use(((req, _res, next) => requestIp.run(req.ip, next)) as RequestHandler);

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use(
    mcpAuthRouter({
      provider,
      issuerUrl: new URL(config.publicUrl),
      resourceServerUrl: mcpUrl,
      scopesSupported: [...API_TOKEN_SCOPES],
      resourceName: 'Tradeloom',
    }),
  );

  const bearer = requireBearerAuth({
    verifier: provider,
    requiredScopes: ['content:read'],
    resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(mcpUrl),
  });

  app.post('/mcp', express.json({ limit: '1mb' }), bearer, async (req, res) => {
    const api = new TradeloomApi(
      { apiUrl: config.apiUrl, token: req.auth!.token, forwardedFor: req.ip },
      config.fetchImpl,
    );
    // Only the tools of the shop's plan that the connection's scopes allow
    const server = createServer(api, {
      scopes: req.auth!.scopes,
      features: featuresOf(req.auth!.extra),
    });
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      console.error(
        `tradeloom-mcp: request failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: { code: -32603, message: 'Internal error' },
          id: null,
        });
      }
    }
  });

  // Stateless: no event stream to open and no session to end
  const notAllowed: RequestHandler = (_req, res) => {
    res
      .status(405)
      .set('Allow', 'POST')
      .json({
        jsonrpc: '2.0',
        error: { code: -32000, message: 'Method not allowed' },
        id: null,
      });
  };
  app.get('/mcp', notAllowed);
  app.delete('/mcp', notAllowed);

  return app;
}

/** The plan features verifyAccessToken put on the request (absent from an older gateway) */
function featuresOf(
  extra: Record<string, unknown> | undefined,
): TenantFeature[] | undefined {
  const parsed = z.array(TenantFeatureSchema).safeParse(extra?.features);
  return parsed.success ? parsed.data : undefined;
}
