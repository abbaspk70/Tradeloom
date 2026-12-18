import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  CreateTradeInDraftsSchema,
  EntityAttributeResponseSchema,
  FaqSchema,
  SaveTradeInPageTemplatesSchema,
  SaveTradeInPageTextSchema,
  TRADE_IN_DRAFTS_PER_REQUEST,
  TRADE_IN_PLACEHOLDERS,
  TRADE_IN_PRICES_PER_ENTITY_MAX,
  TradeInBasePricePageSchema,
  TradeInChangeSetSchema,
  TradeInPageResponseSchema,
  TradeInPageTemplatesResponseSchema,
} from '@tradeloom/contracts';
import type { TradeInChangeSet, TradeInDraftInput } from '@tradeloom/contracts';
import type { TradeloomApi } from './api';
import { asJson, guarded } from './format';

// Trade-in base prices (what the shop pays per device and storage size) and the
// trade-in pages' texts (docs/design/content-agent.md, designs 2d and 2e). Questions,
// deductions and rounding are not drafted here.

const PLACEHOLDERS = Object.entries(TRADE_IN_PLACEHOLDERS)
  .map(([name, meaning]) => `{${name}} (${meaning})`)
  .join(', ');

const READ_ONLY = { readOnlyHint: true, openWorldHint: false } as const;
const DRAFTING = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
} as const;

const { changeSetId, title, summary } = CreateTradeInDraftsSchema.shape;

const PriceInputSchema = z.strictObject({
  size: z
    .string()
    .trim()
    .min(1)
    .nullable()
    .describe(
      'A storage size by its label, e.g. "128 GB"; null for the one price of a device without sizes',
    ),
  price: z.number().min(0).max(10_000_000),
});

/** A set's drafts as the agent reads them: prices or texts, old → new */
const draftsOf = (set: TradeInChangeSet) =>
  set.drafts.map((draft) => {
    const { payload, view } = draft;
    const outcome = {
      changedSince: view.changedSince,
      status: draft.status,
      error: draft.error,
      warnings: draft.warnings,
    };
    if (payload.action === 'setTradeInPageTemplates') {
      return {
        kind: 'templates',
        texts: view.texts,
        faq: view.faq,
        ...outcome,
      };
    }
    const device = {
      entityId: payload.entityId,
      device: view.entityName,
      path: view.parentPath,
    };
    return payload.action === 'setTradeInPrices'
      ? { kind: 'prices', ...device, prices: view.rows, ...outcome }
      : { kind: 'page texts', ...device, texts: view.texts, ...outcome };
  });

/** One POST of trade-in drafts, reported as the agent reads a set */
async function postDrafts(
  api: TradeloomApi,
  fields: { changeSetId?: string; title?: string; summary?: string },
  drafts: TradeInDraftInput[],
) {
  if (!fields.changeSetId && !(fields.title && fields.summary)) {
    throw new Error(
      'The first trade-in draft call of a task needs a title and a summary; later calls pass changeSetId.',
    );
  }
  const set = await api.post(TradeInChangeSetSchema, '/trade-in-drafts', {
    ...fields,
    drafts,
  });
  return asJson({
    changeSetId: set.id,
    title: set.title,
    status: set.status,
    draftsInSet: set.drafts.length,
    drafts: draftsOf(set),
    next: 'Pass changeSetId to further trade-in draft calls (prices and page texts share a set). Nothing changes until an admin approves the set in Tradeloom → Drafts (Trade-in).',
  });
}

export function registerTradeInTools(
  server: McpServer,
  api: TradeloomApi,
  allowed: { draft: boolean } = { draft: true },
): void {
  /** The trade-in price attribute's values by label and key, lower case */
  const sizeIds = async () => {
    const attributes = await api.get(
      z.array(EntityAttributeResponseSchema),
      '/entity-attributes',
    );
    const storage = attributes.find((attribute) => attribute.isTradeinKey);
    const ids = new Map<string, string>();
    for (const value of storage?.values ?? []) {
      ids.set(value.label.toLowerCase(), value.id);
      ids.set(value.value.toLowerCase(), value.id);
    }
    return { name: storage?.name ?? null, ids };
  };

  server.registerTool(
    'get_trade_in_prices',
    {
      title: 'Trade-in prices',
      description:
        "Devices' trade-in base prices (what the shop pays for a device in top condition, before the answers' deductions), per storage size. One device with entityId (from find_devices), else every priced device, 100 per page. A device's sizes are its storage attribute values (find_devices); a device without sizes has one price (size null).",
      inputSchema: {
        entityId: z.uuid().optional(),
        page: z.number().int().min(1).default(1),
      },
      annotations: READ_ONLY,
    },
    ({ entityId, page }) =>
      guarded(async () => {
        const result = await api.get(
          TradeInBasePricePageSchema,
          '/trade-in/prices',
          {
            ...(entityId && { entityId }),
            page,
            limit: 100,
          },
        );
        const devices = new Map<
          string,
          {
            entityId: string;
            name: string;
            prices: { size: string | null; price: number }[];
          }
        >();
        for (const row of result.data) {
          const device = devices.get(row.entity.id) ?? {
            entityId: row.entity.id,
            name: row.entity.name,
            prices: [],
          };
          device.prices.push({
            size: row.attributeValue?.label ?? null,
            price: row.price,
          });
          devices.set(row.entity.id, device);
        }
        return asJson({ devices: [...devices.values()], meta: result.meta });
      }),
  );

  server.registerTool(
    'get_trade_in_page_templates',
    {
      title: 'Trade-in page templates',
      description: `The texts every device's trade-in page uses unless the device has its own (description as HTML, SEO title, SEO description) and the FAQ all trade-in pages share. Placeholders filled per device: ${PLACEHOLDERS}.`,
      inputSchema: {},
      annotations: READ_ONLY,
    },
    () =>
      guarded(async () =>
        asJson(
          await api.get(
            TradeInPageTemplatesResponseSchema,
            '/trade-in/page-templates',
          ),
        ),
      ),
  );

  server.registerTool(
    'get_trade_in_page',
    {
      title: 'A device’s trade-in page',
      description:
        "One device's trade-in page: its own texts (own; null = the template applies) and the page as the store gets it, placeholders filled (page; null when the device has no trade-in price, so no page).",
      inputSchema: { entityId: z.uuid() },
      annotations: READ_ONLY,
    },
    ({ entityId }) =>
      guarded(async () =>
        asJson(
          await api.get(
            TradeInPageResponseSchema,
            `/trade-in/pages/${entityId}`,
          ),
        ),
      ),
  );

  server.registerTool(
    'get_trade_in_change_set',
    {
      title: 'Get a trade-in change set',
      description:
        "A trade-in change set's status and each draft's outcome (pending, applied, stale: prices or texts changed after drafting, failed with its error, left out), with its prices or texts old → new and warnings.",
      inputSchema: { id: z.guid() },
      annotations: READ_ONLY,
    },
    ({ id }) =>
      guarded(async () => {
        const set = await api.get(
          TradeInChangeSetSchema,
          `/trade-in-drafts/${id}`,
        );
        return asJson({
          id: set.id,
          title: set.title,
          status: set.status,
          error: set.error,
          decidedAt: set.decidedAt,
          drafts: draftsOf(set),
        });
      }),
  );

  if (!allowed.draft) return;

  server.registerTool(
    'draft_trade_in_prices',
    {
      title: 'Draft trade-in prices',
      description:
        "Draft devices' trade-in base prices: per device (entityId) its whole new price list by storage size label. Sizes left out lose their price, so send every size the device should keep (read them first with get_trade_in_prices). Only sizes the device has can be priced; a device without sizes gets one price with size null. Nothing changes until an admin approves the set. Drafting the same device again (same changeSetId) replaces its draft whole.",
      inputSchema: {
        changeSetId: changeSetId.describe(
          'The trade-in change set to add to (from the first call of the task). Leave out only on the first call.',
        ),
        title: title.describe(
          'A new set: a short title, e.g. "iPhone 13 trade-in −10%". On a later call, replaces it.',
        ),
        summary: summary.describe(
          'A new set: the rule the person gave (amount, percentage, rounding), which devices it covers, and anything left out or uncertain.',
        ),
        devices: z
          .array(
            z.strictObject({
              entityId: z.uuid(),
              prices: z
                .array(PriceInputSchema)
                .max(TRADE_IN_PRICES_PER_ENTITY_MAX),
            }),
          )
          .min(1)
          .max(TRADE_IN_DRAFTS_PER_REQUEST),
      },
      annotations: DRAFTING,
    },
    ({ devices, ...fields }) =>
      guarded(async () => {
        const sizes = devices.some((device) =>
          device.prices.some((price) => price.size !== null),
        )
          ? await sizeIds()
          : { name: null, ids: new Map<string, string>() };
        const drafts: TradeInDraftInput[] = devices.map((device) => ({
          action: 'setTradeInPrices',
          entityId: device.entityId,
          prices: device.prices.map(({ size, price }) => {
            if (size === null) return { attributeValueId: null, price };
            const id = sizes.ids.get(size.toLowerCase());
            if (!id) {
              throw new Error(
                sizes.name
                  ? `"${size}" is not a value of ${sizes.name}; use the labels find_devices shows`
                  : 'The shop has no trade-in price attribute: give each device one price with size null',
              );
            }
            return { attributeValueId: id, price };
          }),
        }));
        return postDrafts(api, fields, drafts);
      }),
  );

  server.registerTool(
    'draft_trade_in_page_texts',
    {
      title: 'Draft trade-in page texts',
      description: `Draft devices' own trade-in page texts: description (HTML), seoTitle, seoDescription. Only the texts given change; null or empty drops the device's own text so the template applies again. Read get_trade_in_page_templates and get_trade_in_page first: a device needs its own text only where the template does not fit. Placeholders: ${PLACEHOLDERS}. Nothing changes until an admin approves the set. Drafting the same device again (same changeSetId) replaces its text draft whole.`,
      inputSchema: {
        changeSetId: changeSetId.describe(
          'The trade-in change set to add to (from the first call of the task). Leave out only on the first call.',
        ),
        title: title.describe(
          'A new set: a short title, e.g. "Trade-in texts iPhone 16". On a later call, replaces it.',
        ),
        summary: summary.describe(
          'A new set: what the texts say and why, which devices they cover, and anything left out or uncertain.',
        ),
        devices: z
          .array(
            z.strictObject({
              entityId: z.uuid(),
              ...SaveTradeInPageTextSchema.shape,
            }),
          )
          .min(1)
          .max(TRADE_IN_DRAFTS_PER_REQUEST),
      },
      annotations: DRAFTING,
    },
    ({ devices, ...fields }) =>
      guarded(() =>
        postDrafts(
          api,
          fields,
          devices.map((device) => ({
            action: 'setTradeInPageText',
            ...device,
          })),
        ),
      ),
  );

  server.registerTool(
    'draft_trade_in_page_templates',
    {
      title: 'Draft the trade-in page templates',
      description: `Draft the texts every trade-in page uses unless the device has its own (descriptionTemplate as HTML, seoTitleTemplate, seoDescriptionTemplate) and the shared FAQ (faq: the whole list; questions left out are removed). Only the fields given change. Read get_trade_in_page_templates first. One draft changes every device's page, so say so in the summary. Placeholders: ${PLACEHOLDERS}. Nothing changes until an admin approves the set.`,
      inputSchema: {
        changeSetId: changeSetId.describe(
          'The trade-in change set to add to (from the first call of the task). Leave out only on the first call.',
        ),
        title: title.describe(
          'A new set: a short title, e.g. "Trade-in FAQ". On a later call, replaces it.',
        ),
        summary: summary.describe(
          'A new set: what changes in the templates or FAQ and why.',
        ),
        descriptionTemplate:
          SaveTradeInPageTemplatesSchema.shape.descriptionTemplate,
        seoTitleTemplate: SaveTradeInPageTemplatesSchema.shape.seoTitleTemplate,
        seoDescriptionTemplate:
          SaveTradeInPageTemplatesSchema.shape.seoDescriptionTemplate,
        faq: FaqSchema.optional(),
      },
      annotations: DRAFTING,
    },
    ({
      changeSetId: setId,
      title: setTitle,
      summary: setSummary,
      ...templates
    }) =>
      guarded(() => {
        if (Object.values(templates).every((value) => value === undefined)) {
          throw new Error(
            'Give at least one of descriptionTemplate, seoTitleTemplate, seoDescriptionTemplate, faq',
          );
        }
        return postDrafts(
          api,
          { changeSetId: setId, title: setTitle, summary: setSummary },
          [{ action: 'setTradeInPageTemplates', ...templates }],
        );
      }),
  );
}
