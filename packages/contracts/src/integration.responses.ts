import { z } from 'zod';
import {
  jsonObject,
  LOG_LEVELS,
  paginatedResponse,
  ProviderSchema,
  SYNC_JOB_STATUSES,
  SYNC_RESOURCE_STATUSES,
} from './common.contracts';
import {
  CollectionRuleOverrideRuleSchema,
  CollectionRuleTemplateRuleSchema,
  MatchPolicySchema,
} from './integration.contracts';
import {
  CollectionRuleOverrideRecordSchema,
  CollectionRuleSetTemplateRecordSchema,
  ExternalConnectionRecordSchema,
  FieldMappingRecordSchema,
  IntegrationLogRecordSchema,
  MappingSetRecordSchema,
  SyncJobRecordSchema,
  SyncResourceRecordSchema,
  SyncTargetConfigRecordSchema,
} from './records.generated';

// Response shapes of the integration-service resource endpoints (database-backed).
// Columns stored as strings are narrowed to the values the API accepts on write.
// Conventions: see entity.responses.ts.

export const ExternalConnectionResponseSchema =
  ExternalConnectionRecordSchema.extend({
    provider: ProviderSchema,
    // Secret fields (credential schema type 'password') are stripped server-side
    credentials: jsonObject(),
  });
export type ExternalConnectionResponse = z.infer<
  typeof ExternalConnectionResponseSchema
>;

export const SyncResourceResponseSchema = SyncResourceRecordSchema.extend({
  provider: ProviderSchema,
  syncStatus: z.enum(SYNC_RESOURCE_STATUSES),
});
export type SyncResourceResponse = z.infer<typeof SyncResourceResponseSchema>;

// List rows also carry the display name of the synced entity/node/service (null for
// other resource types, or when the resource no longer exists)
export const SyncResourceListItemSchema = SyncResourceResponseSchema.extend({
  resourceName: z.string().nullable(),
});
export type SyncResourceListItem = z.infer<typeof SyncResourceListItemSchema>;

export const SyncResourcePageResponseSchema = paginatedResponse(
  SyncResourceListItemSchema,
);
export type SyncResourcePageResponse = z.infer<
  typeof SyncResourcePageResponseSchema
>;

export const SyncJobResponseSchema = SyncJobRecordSchema.extend({
  provider: ProviderSchema,
  status: z.enum(SYNC_JOB_STATUSES),
});
export type SyncJobResponse = z.infer<typeof SyncJobResponseSchema>;

export const SyncJobPageResponseSchema = paginatedResponse(
  SyncJobResponseSchema,
);
export type SyncJobPageResponse = z.infer<typeof SyncJobPageResponseSchema>;

export const FieldMappingResponseSchema = FieldMappingRecordSchema.extend({
  // Transformer keys are provider-defined (GET /providers/:provider/transformers)
  config: jsonObject().nullable(),
});
export type FieldMappingResponse = z.infer<typeof FieldMappingResponseSchema>;

export const MappingSetResponseSchema = MappingSetRecordSchema.extend({
  provider: ProviderSchema,
  fieldMappings: z.array(FieldMappingResponseSchema).optional(),
});
export type MappingSetResponse = z.infer<typeof MappingSetResponseSchema>;

export const IntegrationLogResponseSchema = IntegrationLogRecordSchema.extend({
  provider: ProviderSchema.nullable(),
  level: z.enum(LOG_LEVELS),
  payload: jsonObject().nullable(),
});
export type IntegrationLogResponse = z.infer<
  typeof IntegrationLogResponseSchema
>;

export const IntegrationLogPageResponseSchema = paginatedResponse(
  IntegrationLogResponseSchema,
);
export type IntegrationLogPageResponse = z.infer<
  typeof IntegrationLogPageResponseSchema
>;

export const DeletedCountResponseSchema = z.object({
  deleted: z.number().int(),
});

export const SyncTargetConfigResponseSchema =
  SyncTargetConfigRecordSchema.extend({
    provider: ProviderSchema,
  });
export type SyncTargetConfigResponse = z.infer<
  typeof SyncTargetConfigResponseSchema
>;

export const CollectionRuleSetTemplateResponseSchema =
  CollectionRuleSetTemplateRecordSchema.extend({
    provider: ProviderSchema,
    matchPolicy: MatchPolicySchema,
    rules: z.array(CollectionRuleTemplateRuleSchema),
  });
export type CollectionRuleSetTemplateResponse = z.infer<
  typeof CollectionRuleSetTemplateResponseSchema
>;

export const CollectionRuleOverrideResponseSchema =
  CollectionRuleOverrideRecordSchema.extend({
    provider: ProviderSchema,
    matchPolicy: MatchPolicySchema.nullable(),
    rules: z.array(CollectionRuleOverrideRuleSchema),
    syncResource: SyncResourceResponseSchema.optional(),
    // List and detail reads: name of the entity/node/service behind the collection
    resourceName: z.string().nullable().optional(),
  });
export type CollectionRuleOverrideResponse = z.infer<
  typeof CollectionRuleOverrideResponseSchema
>;
