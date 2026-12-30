import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createHostedApp } from './app';

// The hosted connector over real HTTP, the gateway faked at fetch
const GATEWAY = 'http://gateway.test/api';
const APP = 'https://app.example';
const at = '2026-12-08T10:00:00.000Z';
const client = {
  clientId: 'c1',
  clientName: 'Claude',
  redirectUris: ['https://claude.ai/api/mcp/auth_callback'],
  createdAt: at,
};

interface Call {
  method: string;
  path: string;
  body: Record<string, unknown> | undefined;
  authorization: string | null;
  forwardedFor: string | null;
}
type Answer = { status?: number; json: unknown } | undefined;
let calls: Call[] = [];
let route: (call: Call) => Answer = () => undefined;

const fakeFetch = (async (
  input: string | URL | Request,
  init?: RequestInit,
) => {
  const headers = new Headers(init?.headers);
  const url = new URL(String(input));
  const call: Call = {
    method: init?.method ?? 'GET',
    path: url.pathname.replace(/^\/api/, '') + url.search,
    body: init?.body
      ? (JSON.parse(String(init.body)) as Record<string, unknown>)
      : undefined,
    authorization: headers.get('authorization'),
    forwardedFor: headers.get('x-forwarded-for'),
  };
  calls.push(call);
  const answer = route(call) ?? {
    status: 404,
    json: { message: `no route ${call.path}` },
  };
  return new Response(JSON.stringify(answer.json), {
    status: answer.status ?? 200,
    headers: { 'content-type': 'application/json' },
  });
}) as typeof fetch;

let server: Server;
let base: string;

beforeAll(async () => {
  // The issuer must be the address clients reach; tests reach it on localhost
  server = await new Promise<Server>((resolve) => {
    const s = createHostedApp({
      apiUrl: GATEWAY,
      publicUrl: 'http://localhost:1',
      appUrl: APP,
      trustProxy: 0,
      fetchImpl: fakeFetch,
    }).listen(0, () => resolve(s));
  });
  base = `http://localhost:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));
beforeEach(() => {
  calls = [];
  route = () => undefined;
});

describe('the hosted connector', () => {
  it('advertises Tradeloom as the authorization server for /mcp', async () => {
    const as = (await (
      await fetch(`${base}/.well-known/oauth-authorization-server`)
    ).json()) as Record<string, unknown>;
    expect(as).toMatchObject({
      issuer: 'http://localhost:1/',
      authorization_endpoint: 'http://localhost:1/authorize',
      token_endpoint: 'http://localhost:1/token',
      registration_endpoint: 'http://localhost:1/register',
      code_challenge_methods_supported: ['S256'],
      scopes_supported: [
        'content:read',
        'pages:draft',
        'entities:draft',
        'services:draft',
        'prices:draft',
        'tradein:draft',
        'chat:draft',
      ],
    });
    const resource = (await (
      await fetch(`${base}/.well-known/oauth-protected-resource/mcp`)
    ).json()) as Record<string, unknown>;
    expect(resource).toMatchObject({
      resource: 'http://localhost:1/mcp',
      authorization_servers: ['http://localhost:1/'],
    });
  });

  it('registers every client as public: no secret, whatever it asked for', async () => {
    route = (c) =>
      c.method === 'POST' && c.path === '/oauth/clients'
        ? { json: client }
        : undefined;
    const response = await fetch(`${base}/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        client_name: 'Claude',
        redirect_uris: ['https://claude.ai/api/mcp/auth_callback'],
        token_endpoint_auth_method: 'client_secret_post',
      }),
    });
    const body = (await response.json()) as Record<string, unknown>;
    expect(response.status).toBe(201);
    expect(body).toMatchObject({
      client_id: 'c1',
      token_endpoint_auth_method: 'none',
    });
    expect(body).not.toHaveProperty('client_secret');
    expect(calls[0].body).toEqual({
      clientName: 'Claude',
      redirectUris: ['https://claude.ai/api/mcp/auth_callback'],
    });
  });

  it('sends the person to Tradeloom’s consent page with the request', async () => {
    route = (c) =>
      c.path === '/oauth/clients/c1' ? { json: client } : undefined;
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: 'c1',
      redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
      code_challenge: 'x'.repeat(43),
      code_challenge_method: 'S256',
      state: 'st',
      scope: 'content:read content:draft',
    });
    const response = await fetch(`${base}/authorize?${params}`, {
      redirect: 'manual',
    });
    expect(response.status).toBe(302);
    const location = new URL(response.headers.get('location')!);
    expect(location.origin + location.pathname).toBe(`${APP}/connect-claude`);
    expect(Object.fromEntries(location.searchParams)).toMatchObject({
      client_id: 'c1',
      redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
      code_challenge: 'x'.repeat(43),
      state: 'st',
      scope: 'content:read content:draft',
    });
  });

  it('refuses an unregistered redirect address before the consent page', async () => {
    route = (c) =>
      c.path === '/oauth/clients/c1' ? { json: client } : undefined;
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: 'c1',
      redirect_uri: 'https://evil.example/cb',
      code_challenge: 'x'.repeat(43),
      code_challenge_method: 'S256',
    });
    const response = await fetch(`${base}/authorize?${params}`, {
      redirect: 'manual',
    });
    expect(response.status).toBe(400);
  });

  it('exchanges a code through the gateway, and passes its refusal on as invalid_grant', async () => {
    route = (c) => {
      if (c.path === '/oauth/clients/c1') return { json: client };
      if (c.path === '/oauth/token' && c.body?.code === 'good') {
        return {
          json: {
            access_token: 'tl_pat_a',
            token_type: 'Bearer',
            expires_in: 3600,
            refresh_token: 'r',
            scope: 'content:read',
          },
        };
      }
      if (c.path === '/oauth/token')
        return {
          status: 400,
          json: { message: 'invalid_grant: code_verifier does not match' },
        };
      return undefined;
    };
    const exchange = (code: string) =>
      fetch(`${base}/token`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: 'c1',
          code,
          code_verifier: 'v'.repeat(50),
          redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
        }),
      });
    const ok = await exchange('good');
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({
      access_token: 'tl_pat_a',
      refresh_token: 'r',
    });
    expect(calls.find((c) => c.path === '/oauth/token')?.body).toEqual({
      grantType: 'authorization_code',
      clientId: 'c1',
      code: 'good',
      codeVerifier: 'v'.repeat(50),
      redirectUri: 'https://claude.ai/api/mcp/auth_callback',
      resource: null,
    });
    const bad = await exchange('bad');
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ error: 'invalid_grant' });
  });

  it('refuses /mcp without a valid token, pointing to the sign-in', async () => {
    const none = await fetch(`${base}/mcp`, { method: 'POST' });
    expect(none.status).toBe(401);
    expect(none.headers.get('www-authenticate')).toContain(
      'resource_metadata="http://localhost:1/.well-known/oauth-protected-resource/mcp"',
    );
    route = (c) =>
      c.path === '/oauth/token-info'
        ? { status: 401, json: { message: 'Invalid' } }
        : undefined;
    const revoked = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer tl_pat_revoked',
        'content-type': 'application/json',
      },
      body: '{}',
    });
    expect(revoked.status).toBe(401);
  });

  it('runs the tools as the caller, with the caller’s token', async () => {
    route = (c) => {
      if (c.path === '/oauth/token-info') {
        return {
          json: {
            scopes: ['content:read', 'pages:draft'],
            expiresAt: '2099-01-01T00:00:00.000Z',
            clientId: 'c1',
          },
        };
      }
      if (c.path === '/business-profile/content-guidelines') {
        return {
          json: {
            text: 'Write short.',
            seoTitleMax: 70,
            seoDescriptionMax: 160,
            updatedAt: at,
          },
        };
      }
      return undefined;
    };
    const mcp = new Client({ name: 'test', version: '1' });
    await mcp.connect(
      new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
        requestInit: { headers: { authorization: 'Bearer tl_pat_mine' } },
      }),
    );
    const { tools } = await mcp.listTools();
    expect(tools.map((tool) => tool.name)).toContain('draft_pages');

    const result = await mcp.callTool({
      name: 'get_guidelines',
      arguments: {},
    });
    expect(result.isError).not.toBe(true);
    await mcp.close();
    const guidelineCall = calls.find(
      (c) => c.path === '/business-profile/content-guidelines',
    );
    expect(guidelineCall?.authorization).toBe('Bearer tl_pat_mine');
    expect(calls.every((c) => c.authorization === 'Bearer tl_pat_mine')).toBe(
      true,
    );
  });

  it('offers a chat-only shop only its chat tools, with its instructions', async () => {
    route = (c) =>
      c.path === '/oauth/token-info'
        ? {
            json: {
              scopes: ['content:read', 'pages:draft', 'chat:draft'],
              expiresAt: '2099-01-01T00:00:00.000Z',
              clientId: 'c1',
              features: ['chat'],
            },
          }
        : undefined;
    const mcp = new Client({ name: 'test', version: '1' });
    await mcp.connect(
      new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
        requestInit: { headers: { authorization: 'Bearer tl_pat_mine' } },
      }),
    );
    const { tools } = await mcp.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual(
      [
        'chat_unanswered_questions',
        'draft_chat_questions',
        'draft_chat_services',
        'get_chat_change_set',
        'get_guidelines',
        'draft_chat_web_pages',
        'list_chat_questions',
        'list_chat_services',
        'list_chat_web_pages',
      ].sort(),
    );
    expect(mcp.getInstructions()).toContain('list_chat_services');
    expect(mcp.getInstructions()).not.toContain('draft_pages');
    await mcp.close();
  });

  it('offers only the draft tools the connection may use, and no price fields without prices:draft', async () => {
    route = (c) =>
      c.path === '/oauth/token-info'
        ? {
            json: {
              scopes: ['content:read', 'services:draft'],
              expiresAt: '2099-01-01T00:00:00.000Z',
              clientId: 'c1',
            },
          }
        : undefined;
    const mcp = new Client({ name: 'test', version: '1' });
    await mcp.connect(
      new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
        requestInit: { headers: { authorization: 'Bearer tl_pat_services' } },
      }),
    );
    const { tools } = await mcp.listTools();
    const names = tools.map((tool) => tool.name);
    expect(names).not.toContain('draft_pages');
    expect(names).toContain('find_pages');
    expect(names).toContain('draft_service_type_update');
    expect(names).not.toContain('draft_trade_in_prices');
    expect(names).toContain('get_trade_in_prices');
    const updates = tools.find((tool) => tool.name === 'draft_service_updates')!
      .inputSchema as unknown as {
      properties: {
        updates: {
          items: {
            properties: { changes: { properties: Record<string, unknown> } };
          };
        };
      };
    };
    const fields = Object.keys(
      updates.properties.updates.items.properties.changes.properties,
    );
    expect(fields).toContain('seoTitle');
    expect(fields).not.toContain('price');
    expect(fields).not.toContain('campaignPrice');
    const created = tools.find((tool) => tool.name === 'draft_new_services')!
      .inputSchema as unknown as {
      properties: {
        services: {
          items: {
            properties: { fields: { properties: Record<string, unknown> } };
          };
        };
      };
    };
    const newFields = Object.keys(
      created.properties.services.items.properties.fields.properties,
    );
    expect(newFields).toContain('sku');
    expect(newFields).not.toContain('price');
    await mcp.close();
  });
});
