import { SetMetadata } from '@nestjs/common';
import type { TenantFeature } from '@app/shared';

export const REQUIRED_FEATURE_KEY = 'requiredFeature';

/**
 * The part of Tradeloom a route belongs to (docs/design/chatbot.md § 1): a shop whose
 * plan lacks it gets 403. Set on the controller; routes of every plan (auth, settings,
 * team) have none, and `feature-coverage.spec.ts` keeps that list explicit.
 */
export const RequiresFeature = (feature: TenantFeature) =>
  SetMetadata(REQUIRED_FEATURE_KEY, feature);
