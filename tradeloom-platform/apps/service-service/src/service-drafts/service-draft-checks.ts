import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  PrismaService,
  getErrorMessage,
  serviceDraftTargetId,
  draftMessage,
} from '@app/shared';
import type {
  CustomFieldChanges,
  CustomFieldScope,
  SaveContentGuidelinesDto,
  ServiceDraftInput,
} from '@app/shared';
import { campaignNotBelowPrice } from '../campaign-columns';
import { addAttributeGapWarnings } from './attribute-gap-warnings';
import { combinationTaken } from '../service-integrity';
import {
  createDrafts,
  newServiceLookup,
  takenCombinations,
} from './new-service-drafts';

/** A price change larger than this, either way, is a warning */
export const PRICE_CHANGE_WARNING_PERCENT = 30;

/** A submitted draft that passed the checks, with what is stored next to it */
export interface CheckedServiceDraft {
  input: ServiceDraftInput;
  targetId: string;
  /** The record's updatedAt now, to tell later edits from the draft's; null for a new service */
  baseUpdatedAt: Date | null;
  warnings: string[];
}

/** Throws a 400 naming what is wrong (CustomFieldService.changeChecker) */
export type CustomFieldCheck = (
  current: unknown,
  changes: CustomFieldChanges | undefined,
  target: CustomFieldScope,
) => unknown;

type Limits = Pick<
  SaveContentGuidelinesDto,
  'seoTitleMax' | 'seoDescriptionMax'
>;

const serviceCheckSelect = {
  id: true,
  sku: true,
  price: true,
  campaignPrice: true,
  campaignStartsAt: true,
  campaignEndsAt: true,
  isActive: true,
  customFields: true,
  updatedAt: true,
} satisfies Prisma.ServiceSelect;
type ServiceCheck = Prisma.ServiceGetPayload<{
  select: typeof serviceCheckSelect;
}>;

const idsOf = (
  drafts: ServiceDraftInput[],
  action: ServiceDraftInput['action'],
) => [
  ...new Set(
    drafts.flatMap((draft) =>
      draft.action === action ? [serviceDraftTargetId(draft)] : [],
    ),
  ),
];

/**
 * Checks what can be checked without writing (docs/design/content-agent.md, designs
 * 2b and 2c): every service, type and option is the tenant's, one draft per record in
 * a request (a draft for a record the set already drafts replaces that one, so the
 * set's other drafts are not checked again), a campaign price below the price and a
 * campaign ending after it starts (with the values the record keeps), custom field
 * values against their definitions. A new service's option belongs to its type, its
 * entity variant to its entity, and its combination and slug are free.
 * Errors refuse the whole request; large price changes, a repair switched off or
 * without a price, SEO texts over the guidelines and a type's or option's texts using an
 * attribute some of its repairs' devices lack ({attribute.<key>}) are warnings.
 */
export async function checkServiceDrafts(
  prisma: PrismaService,
  tenantId: string,
  incoming: ServiceDraftInput[],
  limits: Limits,
  customFields: CustomFieldCheck,
): Promise<{ errors: string[]; checked: CheckedServiceDraft[] }> {
  const [services, templates, options] = await Promise.all([
    prisma.service.findMany({
      where: { tenantId, id: { in: idsOf(incoming, 'updateService') } },
      select: serviceCheckSelect,
    }),
    prisma.serviceTemplate.findMany({
      where: { tenantId, id: { in: idsOf(incoming, 'updateServiceType') } },
      select: { id: true, customFields: true, updatedAt: true },
    }),
    prisma.serviceOption.findMany({
      where: { tenantId, id: { in: idsOf(incoming, 'updateServiceOption') } },
      select: { id: true, updatedAt: true },
    }),
  ]);
  const serviceById = new Map(services.map((row) => [row.id, row]));
  const templateById = new Map(templates.map((row) => [row.id, row]));
  const optionById = new Map(options.map((row) => [row.id, row]));

  const creates = createDrafts(incoming);
  const [describe, taken] = await Promise.all([
    newServiceLookup(prisma, tenantId, creates),
    takenCombinations(prisma, tenantId, creates),
  ]);
  const newSlugs = creates.flatMap((draft) => {
    const described = describe(draft);
    return 'slug' in described ? [described.slug] : [];
  });
  const takenSlugs = new Set(
    newSlugs.length === 0
      ? []
      : (
          await prisma.service.findMany({
            where: { tenantId, slug: { in: newSlugs } },
            select: { slug: true },
          })
        ).map((row) => row.slug),
  );
  const draftedSlugs = new Set<string>();

  const drafted = new Set<string>();
  const errors: string[] = [];
  const checked: CheckedServiceDraft[] = [];

  incoming.forEach((draft, index) => {
    const problems: string[] = [];
    const warnings: string[] = [];
    const targetId = serviceDraftTargetId(draft);
    const customFieldProblem = (
      current: unknown,
      changes: CustomFieldChanges | undefined,
      target: CustomFieldScope,
    ) => {
      try {
        customFields(current, changes, target);
      } catch (error) {
        if (!(error instanceof HttpException)) throw error;
        problems.push(getErrorMessage(error));
      }
    };

    if (drafted.has(`${draft.action}:${targetId}`)) {
      problems.push(
        'the request has another draft for this record; combine them (one draft per record)',
      );
    }
    let baseUpdatedAt: Date | null = null;
    let found = false;
    switch (draft.action) {
      case 'createService': {
        const described = describe(draft);
        if ('problem' in described) {
          problems.push(described.problem);
          break;
        }
        found = true;
        const holder = taken.get(targetId);
        if (holder) problems.push(combinationTaken(holder));
        if (takenSlugs.has(described.slug)) {
          problems.push(
            `the slug "${described.slug}" (from the name "${described.name}") is taken by another service`,
          );
        } else if (draftedSlugs.has(described.slug)) {
          problems.push(
            `another new service of the request has the slug "${described.slug}"`,
          );
        }
        draftedSlugs.add(described.slug);
        problems.push(...campaignProblems(draft.fields));
        customFieldProblem({}, draft.fields.customFields, 'service');
        if (draft.fields.price == null) {
          warnings.push(draftMessage('noPrice'));
        }
        if (draft.fields.isActive === false) {
          warnings.push(draftMessage('createdOff'));
        }
        warnings.push(...seoWarnings(draft.fields, limits));
        break;
      }
      case 'updateService': {
        const service = serviceById.get(draft.serviceId);
        if (!service) {
          problems.push(`service ${draft.serviceId} not found`);
          break;
        }
        found = true;
        baseUpdatedAt = service.updatedAt;
        problems.push(
          ...campaignProblems({
            price: after(service, draft.changes, 'price'),
            campaignPrice: after(service, draft.changes, 'campaignPrice'),
            campaignStartsAt: after(service, draft.changes, 'campaignStartsAt'),
            campaignEndsAt: after(service, draft.changes, 'campaignEndsAt'),
          }),
        );
        customFieldProblem(
          service.customFields,
          draft.changes.customFields,
          'service',
        );
        warnings.push(...serviceWarnings(service, draft.changes, limits));
        break;
      }
      case 'updateServiceType': {
        const template = templateById.get(draft.serviceTemplateId);
        if (!template) {
          problems.push(`service type ${draft.serviceTemplateId} not found`);
          break;
        }
        found = true;
        baseUpdatedAt = template.updatedAt;
        customFieldProblem(
          template.customFields,
          draft.changes.customFields,
          'serviceTemplate',
        );
        break;
      }
      case 'updateServiceOption': {
        const option = optionById.get(draft.serviceOptionId);
        if (!option) {
          problems.push(`option ${draft.serviceOptionId} not found`);
          break;
        }
        found = true;
        baseUpdatedAt = option.updatedAt;
        break;
      }
    }

    if (problems.length > 0 || !found) {
      errors.push(
        `draft ${index + 1} (${draft.action}): ${problems.join('; ')}`,
      );
    } else {
      checked.push({ input: draft, targetId, baseUpdatedAt, warnings });
    }
    drafted.add(`${draft.action}:${targetId}`);
  });
  if (errors.length === 0) {
    await addAttributeGapWarnings(prisma, tenantId, checked);
  }
  return { errors, checked };
}

type ServiceChanges = Extract<
  ServiceDraftInput,
  { action: 'updateService' }
>['changes'];

/** The value the service has after the change: sent over stored */
const after = <K extends keyof ServiceChanges & keyof ServiceCheck>(
  service: ServiceCheck,
  changes: ServiceChanges,
  key: K,
) => (changes[key] !== undefined ? changes[key] : service[key]);

interface CampaignValues {
  price?: number | Prisma.Decimal | null;
  campaignPrice?: number | Prisma.Decimal | null;
  campaignStartsAt?: string | Date | null;
  campaignEndsAt?: string | Date | null;
}

/** The campaign rules on the values a service has after the draft */
function campaignProblems(values: CampaignValues): string[] {
  const problems: string[] = [];
  const belowPrice = campaignNotBelowPrice(values.price, values.campaignPrice);
  if (belowPrice) problems.push(belowPrice);
  const startsAt = values.campaignStartsAt;
  const endsAt = values.campaignEndsAt;
  if (
    startsAt != null &&
    endsAt != null &&
    new Date(endsAt).getTime() <= new Date(startsAt).getTime()
  ) {
    problems.push('the campaign must end after it starts');
  }
  return problems;
}

function serviceWarnings(
  service: ServiceCheck,
  changes: ServiceChanges,
  limits: Limits,
): string[] {
  const warnings: string[] = [];
  if (changes.price !== undefined) {
    const before = service.price == null ? null : Number(service.price);
    if (changes.price === null && before !== null) {
      warnings.push(draftMessage('priceRemoved', { before: String(before) }));
    } else if (before && changes.price !== null) {
      const percent = ((changes.price - before) / before) * 100;
      if (Math.abs(percent) > PRICE_CHANGE_WARNING_PERCENT) {
        warnings.push(
          draftMessage('priceChange', {
            before: String(before),
            after: String(changes.price),
            percent: `${percent > 0 ? '+' : ''}${Math.round(percent)}`,
          }),
        );
      }
    }
  }
  if (changes.isActive === false && service.isActive) {
    warnings.push(draftMessage('switchesOff'));
  }
  // Filling an empty SKU is routine; replacing one may break what the store or
  // stock keeping matches on
  if (changes.sku !== undefined && service.sku && changes.sku !== service.sku) {
    warnings.push(
      changes.sku
        ? draftMessage('skuChanged', { sku: service.sku })
        : draftMessage('skuRemoved', { sku: service.sku }),
    );
  }
  warnings.push(...seoWarnings(changes, limits));
  return warnings;
}

function seoWarnings(
  texts: { seoTitle?: string | null; seoDescription?: string | null },
  limits: Limits,
): string[] {
  const warnings: string[] = [];
  if (texts.seoTitle && texts.seoTitle.length > limits.seoTitleMax) {
    warnings.push(
      draftMessage('seoTitleLong', {
        length: String(texts.seoTitle.length),
        max: String(limits.seoTitleMax),
      }),
    );
  }
  if (
    texts.seoDescription &&
    texts.seoDescription.length > limits.seoDescriptionMax
  ) {
    warnings.push(
      draftMessage('seoDescriptionLong', {
        length: String(texts.seoDescription.length),
        max: String(limits.seoDescriptionMax),
      }),
    );
  }
  return warnings;
}
