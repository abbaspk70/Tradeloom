import * as Contracts from '@tradeloom/contracts';
import { fetchParsed } from './client';
import type { OAuthAuthorizeData } from '@/types';

// Connecting Claude through the hosted connector (docs/design/content-agent.md 4a)
export const oauthApi = {
  /** Public: the app asking to connect (its name, its registered addresses) */
  getClient: (clientId: string) =>
    fetchParsed(Contracts.OAuthClientSchema, `/oauth/clients/${encodeURIComponent(clientId)}`, {
      skipAuthRefresh: true,
    }),

  /** The signed-in person's answer; returns where to send the browser */
  authorize: (token: string, data: OAuthAuthorizeData) =>
    fetchParsed(Contracts.OAuthRedirectSchema, '/oauth/authorize', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),
};
