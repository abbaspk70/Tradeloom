import { BRAND_NAME } from '@tradeloom/brand';
import { request } from 'node:https';
import type { IncomingHttpHeaders, IncomingMessage } from 'node:http';
import { lookup as dnsLookup } from 'node:dns';
import { BlockList, isIP } from 'node:net';
import type { LookupFunction } from 'node:net';

// chat-service reads pages of the shop's own website (docs/design/chatbot.md § 2). The
// addresses come from the shop, so every read is limited: https only, on one of the
// shop's website addresses, never a private or local network address (checked on the
// address actually connected to, after DNS), few redirects, a time and size limit.

export const READ_TIMEOUT_MS = 10_000;
/**
 * A sitemap's wait: WordPress plugins (Yoast) make one on request, and a shop's list of a few
 * hundred pages took 14 s
 */
export const SITEMAP_TIMEOUT_MS = 30_000;
export const MAX_PAGE_BYTES = 2 * 1024 * 1024;
export const MAX_REDIRECTS = 3;
const USER_AGENT_NAME = `${BRAND_NAME}Chat`;
const USER_AGENT = `${USER_AGENT_NAME}/1.0 (reads the shop's own pages for its website chat)`;

/**
 * A read that failed for a reason the shop can act on; the message is shown to it. `passing`:
 * likely to work next time (a timeout, the server down), so the page's last text is kept.
 */
export class PageReadError extends Error {
  constructor(
    message: string,
    readonly passing = false,
  ) {
    super(message);
  }
}

// Separate lists: one list checks an IPv4 address against IPv6 rules too (as mapped)
const blockedV4 = new BlockList();
const blockedV6 = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  blockedV4.addSubnet(network, prefix, 'ipv4');
}
for (const [network, prefix] of [
  ['::', 96], // unspecified, loopback, IPv4-compatible
  ['::ffff:0:0', 96], // IPv4-mapped in hex; the dotted form is checked as IPv4
  ['64:ff9b::', 96], // NAT64
  ['100::', 64],
  ['2001::', 32], // Teredo
  ['2001:db8::', 32],
  ['2002::', 16], // 6to4
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const) {
  blockedV6.addSubnet(network, prefix, 'ipv6');
}

/** Whether an IP address is on the public internet (not private, local or reserved) */
export function isPublicAddress(address: string): boolean {
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(address)?.[1];
  if (mapped) return isPublicAddress(mapped);
  const family = isIP(address);
  if (family === 4) return !blockedV4.check(address, 'ipv4');
  if (family === 6) return !blockedV6.check(address, 'ipv6');
  return false;
}

/** DNS for the connection: refuses a name that resolves to any non-public address */
export const publicLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, '', 0);
    const list = addresses;
    if (
      list.length === 0 ||
      list.some((entry) => !isPublicAddress(entry.address))
    ) {
      const refused: NodeJS.ErrnoException = new Error(
        `${hostname} is not a public address`,
      );
      refused.code = 'ENOTPUBLIC';
      return callback(refused, '', 0);
    }
    if (options.all) return callback(null, list);
    callback(null, list[0].address, list[0].family);
  });
};

export type FetchedPage = { url: string; contentType: string; body: string };

/** How long a read may take and how much it may read */
export type ReadLimits = { timeoutMs: number; maxBytes: number };
const PAGE_LIMITS: ReadLimits = {
  timeoutMs: READ_TIMEOUT_MS,
  maxBytes: MAX_PAGE_BYTES,
};
export const SITEMAP_LIMITS: ReadLimits = {
  timeoutMs: SITEMAP_TIMEOUT_MS,
  maxBytes: MAX_PAGE_BYTES,
};
/**
 * A price list from a link (docs/design/chatbot.md L6): up to the plan ceiling's 5,000 rows, a
 * file a booking app or Google Sheets makes on request
 */
export const PRICE_LIST_LIMITS: ReadLimits = {
  timeoutMs: SITEMAP_TIMEOUT_MS,
  maxBytes: 5 * 1024 * 1024,
};

type Accept = 'html' | 'xml' | 'json' | 'csv';
const ACCEPT_HEADERS: Record<Accept, string> = {
  html: 'text/html,application/xhtml+xml',
  xml: 'application/xml,text/xml',
  json: 'application/json',
  csv: 'text/csv,text/plain;q=0.9,*/*;q=0.5',
};

// What servers send a CSV file as (a script's download often has no CSV type of its own)
const CSV_TYPES = new Set([
  'text/csv',
  'application/csv',
  'text/comma-separated-values',
  'text/plain',
  'application/octet-stream',
  'application/vnd.ms-excel',
  '',
]);

/**
 * Reads an address: `allowed` says whether an origin is one of the shop's website
 * addresses, checked for the address and every redirect
 */
export async function fetchPage(
  url: string,
  allowed: (origin: string) => boolean,
  accept: Accept,
  limits: ReadLimits = PAGE_LIMITS,
): Promise<FetchedPage> {
  let current = new URL(url);
  for (let hop = 0; ; hop++) {
    checkAddress(current, allowed);
    const response = await get(current, accept, limits.timeoutMs);
    const status = response.statusCode ?? 0;
    if (status >= 300 && status < 400 && response.headers.location) {
      response.resume();
      if (hop >= MAX_REDIRECTS) {
        throw new PageReadError('The page redirects too many times');
      }
      current = new URL(response.headers.location, current);
      continue;
    }
    if (status !== 200) {
      response.resume();
      throw statusError(status, response.headers);
    }
    const contentType = String(response.headers['content-type'] ?? '');
    const kind = contentType.split(';')[0].trim().toLowerCase();
    if (!fitsAccept(accept, kind)) {
      response.resume();
      throw new PageReadError(NOT_FITTING[accept](kind));
    }
    const body = await readBody(response, contentType, limits);
    return { url: current.toString(), contentType: kind, body };
  }
}

export function fitsAccept(accept: Accept, kind: string): boolean {
  switch (accept) {
    case 'html':
      return kind === 'text/html' || kind === 'application/xhtml+xml';
    case 'json':
      return kind === 'application/json' || kind.endsWith('+json');
    case 'xml':
      return kind.endsWith('/xml') || kind === 'text/plain' || kind === '';
    case 'csv':
      return CSV_TYPES.has(kind);
  }
}

const NOT_FITTING: Record<Accept, (kind: string) => string> = {
  html: (kind) => `Not a web page (${kind || 'no content type'})`,
  json: (kind) => `Not a search answer (${kind || 'no content type'})`,
  xml: (kind) => `Not a sitemap (${kind})`,
  csv: (kind) =>
    kind === 'text/html'
      ? 'The address gives a web page, not a CSV file'
      : `Not a CSV file (${kind})`,
};

/**
 * A read answered with another status than 200. A firewall that refuses servers (Cloudflare
 * answers a hosting provider's addresses with its block page, whatever the user agent) is
 * named, with what the shop can do: the plain status told it nothing (primemobile.se). Kept
 * as passing: such a block is often switched on and off, and the last text stays meanwhile.
 */
export function statusError(
  status: number,
  headers: IncomingHttpHeaders,
): PageReadError {
  const cloudflare =
    /cloudflare/i.test(String(headers.server ?? '')) || 'cf-ray' in headers;
  if (cloudflare && (status === 403 || status === 503)) {
    return new PageReadError(
      `The website's firewall (Cloudflare) refused the reader (it answered ${status}). The shop can allow it in Cloudflare with a rule that skips the checks for the user agent "${USER_AGENT_NAME}"`,
      true,
    );
  }
  return new PageReadError(
    `The website answered ${status}`,
    status >= 500 || status === 429,
  );
}

function checkAddress(url: URL, allowed: (origin: string) => boolean) {
  if (url.protocol !== 'https:') {
    throw new PageReadError('Only https addresses are read');
  }
  if (url.username || url.password) {
    throw new PageReadError('Addresses with a user name are not read');
  }
  if (!allowed(url.origin)) {
    throw new PageReadError(
      `${url.origin} is not one of your website addresses (Chat → Settings)`,
    );
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  // An IP address is connected to without DNS, so it is checked here
  if (isIP(host) && !isPublicAddress(host)) {
    throw new PageReadError(`${host} is not a public address`);
  }
}

function get(
  url: URL,
  accept: Accept,
  timeoutMs: number,
): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const req = request(url, {
      method: 'GET',
      lookup: publicLookup,
      timeout: timeoutMs,
      headers: {
        'user-agent': USER_AGENT,
        accept: ACCEPT_HEADERS[accept],
        'accept-encoding': 'identity',
      },
    });
    req.on('response', resolve);
    req.on('timeout', () =>
      req.destroy(
        new PageReadError('The website did not answer in time', true),
      ),
    );
    req.on('error', (error: NodeJS.ErrnoException) =>
      reject(
        error instanceof PageReadError
          ? error
          : new PageReadError(
              readFailure(error),
              PASSING_CODES.has(error.code ?? ''),
            ),
      ),
    );
    req.end();
  });
}

function readBody(
  response: IncomingMessage,
  contentType: string,
  limits: ReadLimits,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const timer = setTimeout(
      () =>
        response.destroy(
          new PageReadError('The page took too long to read', true),
        ),
      limits.timeoutMs,
    );
    response.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > limits.maxBytes) {
        response.destroy(
          new PageReadError(
            `The page is larger than ${sizeText(limits.maxBytes)}`,
          ),
        );
        return;
      }
      chunks.push(chunk);
    });
    response.on('error', (error) => {
      clearTimeout(timer);
      reject(
        error instanceof PageReadError
          ? error
          : new PageReadError('The page could not be read to the end', true),
      );
    });
    response.on('end', () => {
      clearTimeout(timer);
      resolve(decode(Buffer.concat(chunks), contentType));
    });
  });
}

// The body in its declared character set (UTF-8 when none or unknown)
export function decode(bytes: Buffer, contentType: string): string {
  const charset = /charset=["']?([\w-]+)/i.exec(contentType)?.[1];
  try {
    return new TextDecoder(charset ?? 'utf-8').decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

// Network failures that usually pass
const PASSING_CODES = new Set([
  'EAI_AGAIN',
  'ECONNREFUSED',
  'ECONNRESET',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ETIMEDOUT',
]);

function readFailure(error: NodeJS.ErrnoException): string {
  switch (error.code) {
    case 'ENOTPUBLIC':
      return error.message;
    case 'ENOTFOUND':
    case 'EAI_AGAIN':
      return 'The website’s name was not found';
    case 'ECONNREFUSED':
    case 'ECONNRESET':
    case 'EHOSTUNREACH':
    case 'ENETUNREACH':
      return 'The website could not be reached';
    default:
      return error.code?.startsWith('ERR_TLS') || error.code?.includes('CERT')
        ? 'The website’s certificate is not valid'
        : 'The website could not be reached';
  }
}

// A size limit as the shop reads it: "2 MB", "200 kB"
const sizeText = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${Math.round(bytes / 1024 / 1024)} MB`
    : `${Math.round(bytes / 1024)} kB`;
