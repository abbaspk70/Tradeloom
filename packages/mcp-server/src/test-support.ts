import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { TradeloomApi } from './api';
import { createServer } from './server';
import type { Caller } from './server';

// The tool tests' harness: a real MCP client over an in-memory transport, the API
// faked at fetch

export const API = 'http://gateway.test/api';
export const TOKEN = 'tl_pat_test-token';
export const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const at = '2026-12-01T10:00:00.000Z';

export const page = (data: unknown[]) => ({
  data,
  meta: { total: data.length, page: 1, limit: 50, totalPages: 1 },
});

export interface Call {
  method: string;
  url: URL;
  body: unknown;
  authorization: string | null;
}
export type Route = (
  call: Call,
) =>
  | { status?: number; json: unknown; headers?: Record<string, string> }
  | undefined;

export async function connect(route: Route, caller: Caller = {}) {
  const calls: Call[] = [];
  const fakeFetch = (async (
    input: string | URL | Request,
    init?: RequestInit,
  ) => {
    const headers = new Headers(init?.headers);
    const call: Call = {
      method: init?.method ?? 'GET',
      url: new URL(String(input)),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      authorization: headers.get('authorization'),
    };
    calls.push(call);
    const answer = route(call) ?? {
      status: 404,
      json: { message: `no route ${call.url.pathname}` },
    };
    return new Response(JSON.stringify(answer.json), {
      status: answer.status ?? 200,
      headers: { 'content-type': 'application/json', ...answer.headers },
    });
  }) as typeof fetch;
  const server = createServer(
    new TradeloomApi({ apiUrl: API, token: TOKEN }, fakeFetch),
    caller,
  );
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(clientSide);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = (await client.callTool({
      name,
      arguments: args,
    })) as CallToolResult;
    const text = result.content
      .map((part) => (part.type === 'text' ? part.text : ''))
      .join('');
    return {
      isError: result.isError === true,
      text,
      json: () => JSON.parse(text) as Record<string, unknown>,
    };
  };
  return { client, calls, call };
}

export const at$ = (call: Call, method: string, path: string) =>
  call.method === method && call.url.pathname === `/api${path}`;
