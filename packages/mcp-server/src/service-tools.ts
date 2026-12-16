import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  CreateServiceDraftSchema,
  CreateServiceDraftsSchema,
  NewServiceDraftFieldsSchema,
  REPAIR_PLACEHOLDERS,
  CustomFieldResponseSchema,
  ServiceDraftChangesSchema,
  SERVICE_DRAFTS_PER_REQUEST,
  ServiceChangeSetSchema,
  ServicePageResponseSchema,
  ServiceQuerySchema,
  ServiceResponseSchema,
  ServiceTemplateResponseSchema,
  UpdateServiceDraftSchema,
  UpdateServiceOptionDraftSchema,
  UpdateServiceTypeDraftSchema,
} from '@tradeloom/contracts';
import type {
  ServiceDraftInputSchema,
  ServiceResponse,
} from '@tradeloom/contracts';
import type { TradeloomApi } from './api';
import { asJson, guarded } from './format';

// Services (e.g. a shop's repairs), their types and options: read, draft changes to
// existing ones and new services (docs/design/content-agent.md, designs 2b and 2c)

const READ_ONLY = { readOnlyHint: true, openWorldHint: false } as const;
const DRAFTING = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
} as const;

const amount = (value: string | null) => (value == null ? null : Number(value));

/** A service in a list: what identifies it, its price and state, not its texts */
function serviceSummary(service: ServiceResponse) {
  return {
    id: service.id,
    name: service.name,
    entity: service.entity?.name ?? service.entityId,
    entityVariant: service.entityVariant?.name ?? null,
    serviceType: service.serviceTemplate?.name ?? service.serviceTemplateId,
    option: service.serviceOption?.label ?? null,
    price: amount(service.price),
    priceIsFrom: service.priceIsFrom,
    campaignPrice: amount(service.campaignPrice),
    campaignStartsAt: service.campaignStartsAt,
    campaignEndsAt: service.campaignEndsAt,
    availability: service.availability,
    leadTimeDays: service.leadTimeDays,
    isActive: service.isActive,
    updatedAt: service.updatedAt,
  };
}

const { changeSetId, title, summary } = CreateServiceDraftsSchema.shape;
const changeSetFields = {
  changeSetId: changeSetId.describe(
    'The service change set to add to (from the first service draft call of the task). Leave out only on the first call. A draft for a record the set already has one for replaces it.',
  ),
  title: title.describe(
    'A new set: a short title, e.g. "Screen prices +5 % for iPhone 13". On a later call, replaces it.',
  ),
  summary: summary.describe(
    'A new set: what it does and why, the rule behind every price (as the person gave it), services left out and why, and anything uncertain.',
  ),
};
type ChangeSetFields = {
  changeSetId?: string;
  title?: string;
  summary?: string;
};

const ServiceUpdateSchema = UpdateServiceDraftSchema.omit({ action: true });
// Without the prices permission the tool has no price fields at all
const ServiceUpdateWithoutPricesSchema = ServiceUpdateSchema.extend({
  changes: ServiceDraftChangesSchema.omit({
    price: true,
    priceIsFrom: true,
    campaignPrice: true,
    campaignStartsAt: true,
    campaignEndsAt: true,
  }).refine(
    (changes) => Object.keys(changes).length > 0,
    'Name at least one change',
  ),
});
const NewServiceSchema = CreateServiceDraftSchema.omit({ action: true });
const NewServiceWithoutPricesSchema = NewServiceSchema.extend({
  fields: NewServiceDraftFieldsSchema.omit({
    price: true,
    priceIsFrom: true,
    campaignPrice: true,
    campaignStartsAt: true,
    campaignEndsAt: true,
  }).prefault({}),
});
const ServiceTypeUpdateShape = UpdateServiceTypeDraftSchema.omit({
  action: true,
}).shape;
const ServiceOptionUpdateShape = UpdateServiceOptionDraftSchema.omit({
  action: true,
}).shape;

export function registerServiceTools(
  server: McpServer,
  api: TradeloomApi,
  allowed: { draft: boolean; prices: boolean } = { draft: true, prices: true },
): void {
  server.registerTool(
    'find_services',
    {
      title: 'Find services',
      description:
        "Search services (e.g. repairs) by name, slug or SKU, or list a service type's, a device's (entityId), the active or inactive ones, or by availability. Paginated: page, limit (max 100). Returns summaries with prices; get_service has the texts and custom fields.",
      inputSchema: ServiceQuerySchema.shape,
      annotations: READ_ONLY,
    },
    (query) =>
      guarded(async () => {
        const result = await api.get(
          ServicePageResponseSchema,
          '/services',
          query,
        );
        return asJson({
          ...result.meta,
          services: result.data.map(serviceSummary),
        });
      }),
  );

  server.registerTool(
    'get_service',
    {
      title: 'Get a service',
      description:
        "One service in full: price, campaign, availability, lead time, repair time, SEO texts, its own description (descriptionHtml; null: its type's description is shown) and its own custom field values, with its device, type and option.",
      inputSchema: { id: z.guid() },
      annotations: READ_ONLY,
    },
    ({ id }) =>
      guarded(async () => {
        const service = await api.get(ServiceResponseSchema, `/services/${id}`);
        return asJson({
          ...serviceSummary(service),
          slug: service.slug,
          sku: service.sku,
          durationMinutes: service.durationMinutes,
          durationMaxMinutes: service.durationMaxMinutes,
          seoTitle: service.seoTitle,
          seoDescription: service.seoDescription,
          descriptionHtml: service.descriptionHtml,
          customFields: service.customFields,
          serviceTypeId: service.serviceTemplateId,
          optionId: service.serviceOptionId,
          entityId: service.entityId,
        });
      }),
  );

  server.registerTool(
    'list_service_types',
    {
      title: 'Service types',
      description:
        'The service types (e.g. repair types) with their options (part types) and ids, shared texts (description, FAQ, SEO templates), warranty and repair time, and the custom fields services and types may carry.',
      annotations: READ_ONLY,
    },
    () =>
      guarded(async () => {
        const [types, customFields] = await Promise.all([
          api.get(z.array(ServiceTemplateResponseSchema), '/service-templates'),
          api.get(z.array(CustomFieldResponseSchema), '/custom-fields'),
        ]);
        return asJson({
          serviceTypes: types.map((type) => ({
            id: type.id,
            name: type.name,
            isActive: type.isActive,
            description: type.description,
            faq: type.faq,
            seoTitleTemplate: type.seoTitleTemplate,
            seoDescriptionTemplate: type.seoDescriptionTemplate,
            warrantyMonths: type.warrantyMonths,
            durationMinutes: type.durationMinutes,
            durationMaxMinutes: type.durationMaxMinutes,
            customFields: type.customFields,
            optionsLabel: type.optionsLabel,
            options: type.options.map((option) => ({
              id: option.id,
              label: option.label,
              isActive: option.isActive,
              description: option.description,
              warrantyMonths: option.warrantyMonths,
              durationMinutes: option.durationMinutes,
              durationMaxMinutes: option.durationMaxMinutes,
            })),
            updatedAt: type.updatedAt,
          })),
          customFields: customFields.map(({ key, label, appliesTo, type }) => ({
            key,
            label,
            appliesTo,
            type,
          })),
        });
      }),
  );

  server.registerTool(
    'get_service_change_set',
    {
      title: 'Get a service change set',
      description:
        "A service change set's status and each draft's outcome (pending, applied, stale, failed with its error, left out), with warnings.",
      inputSchema: { id: z.guid() },
      annotations: READ_ONLY,
    },
    ({ id }) =>
      guarded(async () => {
        const set = await api.get(
          ServiceChangeSetSchema,
          `/service-drafts/${id}`,
        );
        return asJson({
          id: set.id,
          title: set.title,
          status: set.status,
          error: set.error,
          decidedAt: set.decidedAt,
          drafts: set.drafts.map((draft) => ({
            position: draft.position,
            action: draft.action,
            target: draft.view.target,
            status: draft.status,
            error: draft.error,
            warnings: draft.warnings,
          })),
        });
      }),
  );

  if (!allowed.draft) return;

  /** Sends the drafts (as the API takes them: its input) and reports the set and the drafts this call added. */
  const send = (
    fields: ChangeSetFields,
    drafts: z.input<typeof ServiceDraftInputSchema>[],
  ) =>
    guarded(async () => {
      if (!fields.changeSetId && !(fields.title && fields.summary)) {
        throw new Error(
          'The first service draft call of a task needs a title and a summary; later calls pass changeSetId.',
        );
      }
      const set = await api.post(ServiceChangeSetSchema, '/service-drafts', {
        ...fields,
        drafts,
      });
      const added = set.drafts.slice(-drafts.length);
      return asJson({
        changeSetId: set.id,
        title: set.title,
        status: set.status,
        draftsInSet: set.drafts.length,
        added: added.map((draft) => ({
          position: draft.position,
          action: draft.action,
          target: draft.view.target,
          current: draft.view.current,
          changes:
            draft.payload.action === 'createService'
              ? draft.payload.fields
              : draft.payload.changes,
          warnings: draft.warnings,
        })),
        next: 'Pass changeSetId to further service draft calls. Nothing changes until an admin approves the set in Tradeloom → Drafts; the store is updated then.',
      });
    });

  server.registerTool(
    'draft_service_updates',
    {
      title: 'Draft service changes',
      description: allowed.prices
        ? 'Draft changes to existing services (e.g. repairs): per service, only the fields that change: sku (the store product code; fill an empty one, change one only when asked), price, priceIsFrom (true: a starting price, shown as "från 1 990 kr"), campaign (campaignPrice below the price, campaignStartsAt, campaignEndsAt; null clears), availability, leadTimeDays, durationMinutes/durationMaxMinutes, seoTitle, seoDescription, descriptionHtml (its own description, HTML; null shows the type description), customFields (key → value, null clears), isActive. Names, devices, types and options are not changed here. One draft per service per set: drafting a service again (same changeSetId) replaces its draft whole. A service edited before approval is skipped.'
        : 'Draft changes to existing services (e.g. repairs): per service, only the fields that change: sku (the store product code; fill an empty one, change one only when asked), availability, leadTimeDays, durationMinutes/durationMaxMinutes, seoTitle, seoDescription, descriptionHtml (its own description, HTML; null shows the type description), customFields (key → value, null clears), isActive. This connection may not change prices or campaigns: when asked to, tell the person it needs to be connected again with price changes allowed. One draft per service per set: drafting a service again (same changeSetId) replaces its draft whole. A service edited before approval is skipped.',
      inputSchema: {
        ...changeSetFields,
        updates: z
          .array(
            allowed.prices
              ? ServiceUpdateSchema
              : ServiceUpdateWithoutPricesSchema,
          )
          .min(1)
          .max(SERVICE_DRAFTS_PER_REQUEST),
      },
      annotations: DRAFTING,
    },
    ({ updates, ...fields }) =>
      send(
        fields,
        updates.map((update) => ({ action: 'updateService', ...update })),
      ),
  );

  server.registerTool(
    'draft_new_services',
    {
      title: 'Draft new services',
      description:
        (allowed.prices
          ? "Draft new services (e.g. a device's repairs): per service its entityId (the device), serviceTemplateId (the type), serviceOptionId (one of the type's options, from list_service_types), entityVariantId (only for services per entity variant), and fields: price, priceIsFrom (true: a starting price, shown with 'från'), campaign, sku, availability, leadTimeDays, durationMinutes/durationMaxMinutes, seoTitle, seoDescription, descriptionHtml, customFields, isActive. "
          : "Draft new services (e.g. a device's repairs): per service its entityId (the device), serviceTemplateId (the type), serviceOptionId (one of the type's options, from list_service_types), entityVariantId (only for services per entity variant), and fields: sku, availability, leadTimeDays, durationMinutes/durationMaxMinutes, seoTitle, seoDescription, descriptionHtml, customFields, isActive. This connection may not set prices: a new service without a price is not offered in the store until an admin sets one; tell the person. ") +
        "Name and slug come from the type's name pattern (shown in the answer). One service per entity, type, option and entity variant: an existing one is refused (draft_service_updates changes it instead). Drafting the same combination again (same changeSetId) replaces its draft whole.",
      inputSchema: {
        ...changeSetFields,
        services: z
          .array(
            allowed.prices ? NewServiceSchema : NewServiceWithoutPricesSchema,
          )
          .min(1)
          .max(SERVICE_DRAFTS_PER_REQUEST),
      },
      annotations: DRAFTING,
    },
    ({ services, ...fields }) =>
      send(
        fields,
        services.map((service) => ({ action: 'createService', ...service })),
      ),
  );

  server.registerTool(
    'draft_service_type_update',
    {
      title: 'Draft a service type change',
      description: `Draft changes to a service type: description ({ html_template }), faq (the whole list of { question, answer }), seoTitleTemplate, seoDescriptionTemplate, warrantyMonths, durationMinutes/durationMaxMinutes, customFields. Every service of the type shows the change (and re-syncs) once approved. Texts may use placeholders, filled per service: ${Object.keys(
        REPAIR_PLACEHOLDERS,
      )
        .map((name) => `{${name}}`)
        .join(
          ', ',
        )}, and {attribute.<key>} for the device's values of an attribute (keys from list_entity_types_and_attributes; empty when the device has none, so use one only where its devices have values).`,
      inputSchema: { ...changeSetFields, ...ServiceTypeUpdateShape },
      annotations: DRAFTING,
    },
    ({ serviceTemplateId, changes, ...fields }) =>
      send(fields, [
        { action: 'updateServiceType', serviceTemplateId, changes },
      ]),
  );

  server.registerTool(
    'draft_service_option_update',
    {
      title: 'Draft an option change',
      description:
        "Draft changes to a service type's option (e.g. a part type): description, warrantyMonths, durationMinutes/durationMaxMinutes. They override the type's values for every service with this option.",
      inputSchema: { ...changeSetFields, ...ServiceOptionUpdateShape },
      annotations: DRAFTING,
    },
    ({ serviceOptionId, changes, ...fields }) =>
      send(fields, [
        { action: 'updateServiceOption', serviceOptionId, changes },
      ]),
  );
}
