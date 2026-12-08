import type { HostedConfig } from './app';

/**
 * The hosted connector's settings. All required: it never guesses where the API or
 * its own public address is.
 */
export function readHostedConfig(
  env: NodeJS.ProcessEnv,
): HostedConfig & { port: number } {
  const required = (name: string) => {
    const value = env[name]?.trim();
    if (!value) throw new Error(`${name} is not set`);
    return value.replace(/\/+$/, '');
  };
  const apiUrl = required('TRADELOOM_API_URL');
  const publicUrl = required('MCP_PUBLIC_URL');
  const appUrl = required('TRADELOOM_APP_URL');
  for (const [name, value] of [
    ['TRADELOOM_API_URL', apiUrl],
    ['MCP_PUBLIC_URL', publicUrl],
    ['TRADELOOM_APP_URL', appUrl],
  ]) {
    if (!/^https?:\/\/[^/]/.test(value))
      throw new Error(`${name} must be an http(s) address`);
  }
  const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(publicUrl);
  if (!publicUrl.startsWith('https://') && !local) {
    throw new Error('MCP_PUBLIC_URL must be https (http only on localhost)');
  }
  const port = Number(env.PORT ?? 4011);
  const trustProxy = Number(env.TRUST_PROXY ?? 1);
  if (!Number.isInteger(port) || !Number.isInteger(trustProxy)) {
    throw new Error('PORT and TRUST_PROXY must be whole numbers');
  }
  return { apiUrl, publicUrl, appUrl, trustProxy, port };
}
