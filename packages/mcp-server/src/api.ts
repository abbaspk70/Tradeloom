import type { z } from 'zod';
import type { Config } from './config';

type QueryValue = string | number | boolean | null | undefined;

/** An API answer other than 2xx, with the gateway's message and correlation id. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly correlationId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function messageOf(body: unknown): string {
  if (body && typeof body === 'object' && 'message' in body) {
    const { message } = body as { message: unknown };
    if (Array.isArray(message)) return message.map(String).join('; ');
    if (typeof message === 'string') return message;
  }
  return 'The API answered with an error';
}

export function toQueryString(query: Record<string, QueryValue>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '')
      params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : '';
}

/**
 * The Tradeloom API as the token's user. Every answer is parsed with its contract
 * schema, so a changed response shape fails loudly instead of reaching the agent half-read.
 */
export class TradeloomApi {
  constructor(
    private readonly config: Config,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  get<S extends z.ZodType>(
    schema: S,
    path: string,
    query: Record<string, QueryValue> = {},
  ) {
    return this.request(schema, 'GET', path + toQueryString(query));
  }

  post<S extends z.ZodType>(schema: S, path: string, body: unknown) {
    return this.request(schema, 'POST', path, body);
  }

  private async request<S extends z.ZodType>(
    schema: S,
    method: string,
    path: string,
    body?: unknown,
  ): Promise<z.infer<S>> {
    const response = await this.send(method, path, body);
    const correlationId = response.headers.get('x-correlation-id') ?? undefined;
    const data: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const ref =
        response.status >= 500 && correlationId
          ? ` (ref ${correlationId})`
          : '';
      throw new ApiError(
        response.status,
        `${response.status}: ${messageOf(data)}${ref}`,
        correlationId,
      );
    }
    const parsed = schema.safeParse(data);
    if (!parsed.success) {
      throw new ApiError(
        response.status,
        `${method} ${path.split('?')[0]} answered in an unexpected shape: ${parsed.error.issues
          .slice(0, 3)
          .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
          .join('; ')}`,
        correlationId,
      );
    }
    return parsed.data;
  }

  private async send(
    method: string,
    path: string,
    body: unknown,
  ): Promise<Response> {
    try {
      return await this.fetchImpl(this.config.apiUrl + path, {
        method,
        headers: {
          ...(this.config.token && {
            authorization: `Bearer ${this.config.token}`,
          }),
          ...(this.config.forwardedFor && {
            'x-forwarded-for': this.config.forwardedFor,
          }),
          accept: 'application/json',
          'user-agent': 'tradeloom-mcp',
          ...(body !== undefined && { 'content-type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(60_000),
      });
    } catch (error) {
      const cause =
        error instanceof Error && error.cause instanceof Error
          ? error.cause.message
          : String(error);
      throw new Error(
        `Could not reach the Tradeloom API at ${this.config.apiUrl}: ${cause}`,
      );
    }
  }
}
