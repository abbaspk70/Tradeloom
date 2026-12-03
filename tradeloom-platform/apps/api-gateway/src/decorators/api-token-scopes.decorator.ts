import { SetMetadata } from '@nestjs/common';
import type { ApiTokenScope } from '@app/shared';

export const API_TOKEN_SCOPES_KEY = 'apiTokenScopes';

/**
 * Opens a route to personal access tokens holding every listed scope
 * (docs/design/content-agent.md). Routes without it refuse token requests;
 * logged-in users are not affected.
 */
export const ApiTokenScopes = (
  ...scopes: [ApiTokenScope, ...ApiTokenScope[]]
) => SetMetadata(API_TOKEN_SCOPES_KEY, scopes);
