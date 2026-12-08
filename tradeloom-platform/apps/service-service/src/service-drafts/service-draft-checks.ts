import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  PrismaService,
  getErrorMessage,
  serviceDraftTargetId,
} from '@app/shared';
import type {
  CustomFieldChanges,
  CustomFieldScope,
  SaveContentGuidelinesDto,
  ServiceDraftInput,
} from '@app/shared';
import { campaignNotBelowPrice } from '../campaign-columns';

/** A price change larger than this, either way, is a warning */
export const PRICE_CHANGE_WARNING_PERCENT = 30;

/** A submitted draft that passed the checks, with what is stored next to it */
export interface CheckedServiceDraft {
  input: ServiceDraftInput;
  targetId: string;
  /** The record's updatedAt now, to tell later edits from the draft's */
  baseUpdatedAt: Date;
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
 * Checks what can be checked without writing (docs/design/content-agent.md, design
 * 2b): every service, type and option is the tenant's, one draft per record in a
 * request (a draft for a record the set already drafts replaces that one, so the
 * set's other drafts are not checked again), a campaign price below the price and a campaign ending after it starts (with
 * the values the record keeps), custom field values against their definitions.
 * Errors refuse the whole request; large price changes, a repair switched off and
 * SEO texts over the guidelines are warnings.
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
    switch (draft.action) {
      case 'updateService': {
        const service = serviceById.get(draft.serviceId);
        if (!service) {
          problems.push(`service ${draft.serviceId} not found`);
          break;
        }
        baseUpdatedAt = service.updatedAt;
        problems.push(...campaignProblems(service, draft.changes));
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
        baseUpdatedAt = option.updatedAt;
        break;
      }
    }

    if (problems.length > 0 || !baseUpdatedAt) {
      errors.push(
        `draft ${index + 1} (${draft.action}): ${problems.join('; ')}`,
      );
    } else {
      checked.push({ input: draft, targetId, baseUpdatedAt, warnings });
    }
    drafted.add(`${draft.action}:${targetId}`);
  });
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

function campaignProblems(
  service: ServiceCheck,
  changes: ServiceChanges,
): string[] {
  const problems: string[] = [];
  const belowPrice = campaignNotBelowPrice(
    after(service, changes, 'price'),
    after(service, changes, 'campaignPrice'),
  );
  if (belowPrice) problems.push(belowPrice);
  const startsAt = after(service, changes, 'campaignStartsAt');
  const endsAt = after(service, changes, 'campaignEndsAt');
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
      warnings.push(`Removes the price (now ${before})`);
    } else if (before && changes.price !== null) {
      const percent = ((changes.price - before) / before) * 100;
      if (Math.abs(percent) > PRICE_CHANGE_WARNING_PERCENT) {
        warnings.push(
          `Price ${before} → ${changes.price} (${percent > 0 ? '+' : ''}${Math.round(percent)} %)`,
        );
      }
    }
  }
  if (changes.isActive === false && service.isActive) {
    warnings.push('Switches the service off: it leaves the store');
  }
  if (changes.seoTitle && changes.seoTitle.length > limits.seoTitleMax) {
    warnings.push(
      `SEO title is ${changes.seoTitle.length} characters (guideline: ${limits.seoTitleMax})`,
    );
  }
  if (
    changes.seoDescription &&
    changes.seoDescription.length > limits.seoDescriptionMax
  ) {
    warnings.push(
      `SEO description is ${changes.seoDescription.length} characters (guideline: ${limits.seoDescriptionMax})`,
    );
  }
  return warnings;
}
