import { z } from 'zod';
import { CONTRACT_MESSAGES } from './contract-messages.contracts';
import { optionalNotNull } from './common.contracts';
import {
  CustomFieldRecordSchema,
  CustomFieldScopeValues,
  CustomFieldTypeValues,
} from './records.generated';

// Conventions: see auth.contracts.ts.

// Fields the shop adds to repair types and repairs, for data the store only shows.
// Values live in each record's customFields map, keyed by the field's key.

export const CustomFieldKeySchema = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,49}$/, CONTRACT_MESSAGES.customFieldKey);

export const CUSTOM_FIELD_TEXT_MAX = 5000;
export const CUSTOM_FIELD_LIST_MAX = 50;

// One value of any field type; the service checks it against the field's type
export const CustomFieldValueSchema = z.union([
  z.string().max(CUSTOM_FIELD_TEXT_MAX),
  z.number(),
  z.boolean(),
  z.array(z.string().max(500)).max(CUSTOM_FIELD_LIST_MAX),
]);
export type CustomFieldValue = z.infer<typeof CustomFieldValueSchema>;

// Values to change on a record: a key not sent is kept, null clears it
export const CustomFieldChangesSchema = z.record(
  CustomFieldKeySchema,
  CustomFieldValueSchema.nullable(),
);
export type CustomFieldChanges = z.infer<typeof CustomFieldChangesSchema>;

// A record's stored values (never null: a cleared field is removed)
export const CustomFieldValuesSchema = z.record(
  z.string(),
  CustomFieldValueSchema,
);
export type CustomFieldValues = z.infer<typeof CustomFieldValuesSchema>;

export const CustomFieldScopeSchema = z.enum(CustomFieldScopeValues);
export type CustomFieldScope = z.infer<typeof CustomFieldScopeSchema>;
export const CustomFieldTypeSchema = z.enum(CustomFieldTypeValues);
export type CustomFieldType = z.infer<typeof CustomFieldTypeSchema>;

const LabelSchema = z.string().trim().min(1).max(100);

export const CreateCustomFieldSchema = z.strictObject({
  key: CustomFieldKeySchema,
  label: LabelSchema,
  appliesTo: CustomFieldScopeSchema,
  type: CustomFieldTypeSchema,
});
export type CreateCustomFieldDto = z.infer<typeof CreateCustomFieldSchema>;

// Key, type and scope are fixed: mappings and stored values depend on them
export const UpdateCustomFieldSchema = z.strictObject({
  label: optionalNotNull(LabelSchema),
});
export type UpdateCustomFieldDto = z.infer<typeof UpdateCustomFieldSchema>;

export const ReorderCustomFieldsSchema = z.strictObject({
  ids: z.array(z.uuidv4()).max(1000),
});
export type ReorderCustomFieldsDto = z.infer<typeof ReorderCustomFieldsSchema>;

// ==================== Responses ====================

export const CustomFieldResponseSchema = CustomFieldRecordSchema;
export type CustomFieldResponse = z.infer<typeof CustomFieldResponseSchema>;

// Records holding a value of the field: a delete clears them (DELETE ?cascade=true)
export const CustomFieldUsageSchema = z.object({
  serviceTemplates: z.number().int(),
  services: z.number().int(),
});
export type CustomFieldUsage = z.infer<typeof CustomFieldUsageSchema>;
