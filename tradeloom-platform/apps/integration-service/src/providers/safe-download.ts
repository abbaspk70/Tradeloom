import { lookup } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP } from 'node:net';
import type { LookupFunction } from 'node:net';

// Addresses a server-side download must never reach: private networks, loopback,
// link-local (cloud metadata at 169.254.169.254), CGNAT, multicast, reserved.
// Two lists: BlockList matches IPv4 addresses against IPv4-mapped IPv6 rules,
// so ::ffff:0:0/96 in a shared list would block every IPv4 address.
const blockedV4 = new BlockList();
const blockedV6 = new BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  blockedV4.addSubnet(address, prefix, 'ipv4');
}
for (const [address, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['::ffff:0:0', 96], // IPv4-mapped
  ['64:ff9b::', 96], // NAT64
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const) {
  blockedV6.addSubnet(address, prefix, 'ipv6');
}

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 0) return false;
  return family === 6
    ? !blockedV6.check(address, 'ipv6')
    : !blockedV4.check(address, 'ipv4');
}

// Resolves like dns.lookup but refuses hosts with any address that is not
// allowed. Used as the socket's lookup, so the checked address is the one
// connected to (no window for DNS rebinding between a check and the request).
const lookupAllowing =
  (isAllowed: (address: string) => boolean): LookupFunction =>
  (hostname, options, callback) => {
    lookup(hostname, { ...options, all: true }, (error, addresses) => {
      if (error) return callback(error, '', 0);
      const refused = addresses.find((a) => !isAllowed(a.address));
      if (refused || addresses.length === 0) {
        return callback(
          new Error(`${hostname} resolves to a non-public address`),
          '',
          0,
        );
      }
      if (options.all) {
        return callback(null, addresses);
      }
      callback(null, addresses[0].address, addresses[0].family);
    });
  };

export interface DownloadOptions {
  maxBytes: number;
  timeoutMs: number;
  maxRedirects?: number;
  /** Defaults to isPublicAddress; specs allow their local test server */
  isAllowedAddress?: (address: string) => boolean;
}

export interface Download {
  body: Buffer;
  /** Media type without parameters, e.g. "image/png"; '' when not sent */
  contentType: string;
}

/**
 * Downloads a URL supplied by a user (e.g. an entity image) on the server without
 * letting it reach internal addresses: http(s) only, every hop (redirects
 * included) must resolve to public addresses, one deadline for the whole
 * download, and the body is capped at maxBytes while it streams.
 */
export function downloadPublicUrl(
  url: string,
  {
    maxBytes,
    timeoutMs,
    maxRedirects = 3,
    isAllowedAddress = isPublicAddress,
  }: DownloadOptions,
): Promise<Download> {
  const hop: Hop = {
    maxBytes,
    signal: AbortSignal.timeout(timeoutMs),
    isAllowed: isAllowedAddress,
    lookup: lookupAllowing(isAllowedAddress),
  };
  const signal = hop.signal;
  return fetchHop(url, maxRedirects, hop).catch((error) => {
    if (signal.aborted) {
      throw new Error(`Download of ${url} timed out after ${timeoutMs}ms`);
    }
    throw error;
  });
}

interface Hop {
  maxBytes: number;
  signal: AbortSignal;
  isAllowed: (address: string) => boolean;
  lookup: LookupFunction;
}

function fetchHop(
  url: string,
  redirectsLeft: number,
  hop: Hop,
): Promise<Download> {
  const { maxBytes, signal } = hop;
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return Promise.reject(new Error(`Not a valid URL: ${url}`));
  }
  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    return Promise.reject(new Error(`Only http(s) URLs can be downloaded`));
  }
  // A literal IP host skips the lookup, so check it here
  const host = target.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) && !hop.isAllowed(host)) {
    return Promise.reject(new Error(`${host} is not a public address`));
  }

  const client = target.protocol === 'https:' ? https : http;
  return new Promise<Download>((resolve, reject) => {
    const request = client.get(
      target,
      { lookup: hop.lookup, signal },
      (response) => {
        const status = response.statusCode ?? 0;
        const location = response.headers.location;
        if (status >= 300 && status < 400 && location) {
          response.resume();
          if (redirectsLeft <= 0) {
            reject(new Error(`Too many redirects downloading ${url}`));
            return;
          }
          fetchHop(
            new URL(location, target).toString(),
            redirectsLeft - 1,
            hop,
          ).then(resolve, reject);
          return;
        }
        if (status !== 200) {
          response.resume();
          reject(new Error(`Download of ${url} failed with status ${status}`));
          return;
        }
        const declared = Number(response.headers['content-length'] ?? 0);
        if (declared > maxBytes) {
          response.destroy();
          reject(new Error(`${url} is larger than ${maxBytes} bytes`));
          return;
        }
        const chunks: Buffer[] = [];
        let received = 0;
        response.on('data', (chunk: Buffer) => {
          received += chunk.length;
          // Content-Length can be missing or wrong; count what actually arrives
          if (received > maxBytes) {
            response.destroy();
            reject(new Error(`${url} is larger than ${maxBytes} bytes`));
            return;
          }
          chunks.push(chunk);
        });
        response.on('end', () =>
          resolve({
            body: Buffer.concat(chunks),
            contentType: (response.headers['content-type'] ?? '')
              .split(';')[0]
              .trim()
              .toLowerCase(),
          }),
        );
        response.on('error', reject);
      },
    );
    request.on('error', reject);
  });
}
