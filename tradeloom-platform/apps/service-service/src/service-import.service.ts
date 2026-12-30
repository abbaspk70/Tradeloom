import { Injectable, Logger } from '@nestjs/common';
import { Service } from '@prisma/client';
import {
  getErrorMessage,
  getErrorStack,
  PrismaService,
  serviceOptionsArgs,
  toServiceSnapshot,
  toSlug,
  found,
  isGuid,
  RecordIndex,
  importMessage,
} from '@app/shared';
import type {
  NamedRecord,
  BulkCreateServiceDto,
  BulkImportServicesResult,
  BulkImportServicesDto,
  ServiceSnapshot,
} from '@app/shared';
import { ServiceEvents } from './service-events';
import { CustomFieldService } from './custom-field.service';
import { campaignColumns, campaignNotBelowPrice } from './campaign-columns';
import { combinationTaken } from './service-integrity';
import {
  optionOf,
  TakenCombinations,
  TemplateWithOptions,
} from './service-import-lookups';

// What a request's rows refer to, read once before the rows are written
interface ImportLookups {
  templates: RecordIndex<TemplateWithOptions & NamedRecord>;
  entities: RecordIndex<NamedRecord>;
  // Each entity's own variants
  variantsByEntity: Map<string, RecordIndex<NamedRecord>>;
  servicesById: Map<string, Service>;
  servicesBySlug: Map<string, Service>;
  combinations: TakenCombinations;
  checkCustomFields: Awaited<ReturnType<CustomFieldService['changeChecker']>>;
}

/**
 * CSV bulk import of services. Types, entities, variants and options are matched by id,
 * handle or name, the service by id or slug (see BulkCreateServiceSchema); everything
 * the rows refer to is read in one query each, then the rows are written in file order
 * (generation: ServiceGenerationService).
 */
@Injectable()
export class ServiceImportService {
  private readonly logger = new Logger(ServiceImportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: ServiceEvents,
    private readonly customFields: CustomFieldService,
  ) {}

  async bulkImport(tenantId: string, dto: BulkImportServicesDto) {
    const results: BulkImportServicesResult = {
      created: 0,
      updated: 0,
      errors: [],
    };

    const createdServiceIds = new Set<string>();
    // Updated services as they were before the import, so their events say what changed
    const updatedServices = new Map<string, ServiceSnapshot>();
    const lookups = await this.loadLookups(tenantId, dto.services);

    for (const [index, row] of dto.services.entries()) {
      // The row's error, with its position in the request
      const fail = (error: string) =>
        results.errors.push({
          row: index + 1,
          error: importMessage('serviceRow', { name: row.name, error }),
        });
      try {
        const outcome = await this.importRow(tenantId, row, lookups);
        if (typeof outcome === 'string') {
          fail(outcome);
        } else if (outcome.previous) {
          if (
            !createdServiceIds.has(outcome.service.id) &&
            !updatedServices.has(outcome.service.id)
          ) {
            updatedServices.set(
              outcome.service.id,
              toServiceSnapshot(outcome.previous),
            );
          }
          results.updated++;
        } else {
          createdServiceIds.add(outcome.service.id);
          results.created++;
        }
      } catch (err) {
        fail(getErrorMessage(err));
      }
    }

    // Emit events for created/updated services asynchronously
    void this.events
      .publishBulk(tenantId, [...createdServiceIds], updatedServices)
      .catch((error) =>
        this.logger.error(
          `Failed to emit sync events after bulk import of services: ${getErrorMessage(error)}`,
          getErrorStack(error),
        ),
      );

    return results;
  }

  /** One row written; a string is the row's error. */
  private async importRow(
    tenantId: string,
    row: BulkCreateServiceDto,
    lookups: ImportLookups,
  ): Promise<{ service: Service; previous?: Service } | string> {
    const template = found(
      lookups.templates.find(row.serviceTemplate),
      row.serviceTemplate,
      'Template',
      'key',
    );
    if (typeof template === 'string') return template;
    const entity = found(
      lookups.entities.find(row.entity),
      row.entity,
      'Entity',
      'slug',
    );
    if (typeof entity === 'string') return entity;

    // Entity variant among the entity's own; not in the file: kept, empty: cleared
    let entityVariantId: string | null | undefined =
      row.entityVariant === undefined ? undefined : null;
    if (row.entityVariant) {
      const match = lookups.variantsByEntity
        .get(entity.id)
        ?.find(row.entityVariant);
      if (!match) {
        return importMessage('variantNotOfEntity', {
          variant: row.entityVariant,
          entity: entity.name,
        });
      }
      const variant = found(match, row.entityVariant, 'Entity variant', 'slug');
      if (typeof variant === 'string') return variant;
      entityVariantId = variant.id;
    }

    // The service: by id when the file has one, else by slug
    let existing: Service | undefined;
    if (row.id) {
      existing = lookups.servicesById.get(row.id.toLowerCase());
      if (!existing) return importMessage('noServiceWithId', { id: row.id });
    } else {
      existing = lookups.servicesBySlug.get(row.slug || toSlug(row.name));
      // Matched only by the slug its name makes: a hand-written row for another entity
      // is a new service, not a reason to move this one (a row with the id may move it)
      if (existing && existing.entityId !== entity.id) {
        return importMessage('slugOfOtherEntity', {
          slug: existing.slug,
          name: existing.name,
        });
      }
    }
    const slug = row.slug || existing?.slug || toSlug(row.name);
    const slugHolder = lookups.servicesBySlug.get(slug);
    if (slugHolder && slugHolder.id !== existing?.id) {
      return importMessage('slugUsedBy', { slug, name: slugHolder.name });
    }

    // Without an option in the file, the row keeps its option (same type) or gets the
    // type's only option
    const option = optionOf(
      template,
      row.serviceVariant,
      existing?.serviceTemplateId === template.id
        ? existing.serviceOptionId
        : undefined,
    );
    if (typeof option === 'string') return option;
    const combination = {
      entityId: entity.id,
      serviceTemplateId: template.id,
      serviceOptionId: option.id,
      entityVariantId:
        entityVariantId === undefined
          ? (existing?.entityVariantId ?? null)
          : entityVariantId,
    };
    const holder = lookups.combinations.heldBy(combination, existing?.id);
    if (holder) return combinationTaken(holder);

    // The values the row leaves: its cells over the stored ones
    const campaignProblem = campaignNotBelowPrice(
      row.price !== undefined ? row.price : existing?.price,
      row.campaignPrice !== undefined
        ? row.campaignPrice
        : existing?.campaignPrice,
    );
    if (campaignProblem) return campaignProblem;

    // Columns the file has change; the others keep their values
    const customFields = lookups.checkCustomFields(
      existing?.customFields,
      row.customFields,
      'service',
    );

    const service = existing
      ? await this.prisma.service.update({
          where: { id: existing.id },
          data: {
            name: row.name,
            slug,
            sku: row.sku,
            price: row.price,
            priceIsFrom: row.priceIsFrom,
            seoTitle: row.seoTitle,
            seoDescription: row.seoDescription,
            // Not in the file: kept; empty: cleared (its type's is sent)
            descriptionHtml:
              row.descriptionHtml === undefined
                ? undefined
                : row.descriptionHtml || null,
            isActive: row.isActive,
            availability: row.availability,
            leadTimeDays: row.leadTimeDays,
            durationMinutes: row.durationMinutes,
            durationMaxMinutes: row.durationMaxMinutes,
            ...campaignColumns(row, existing),
            ...(customFields && { customFields }),
            serviceTemplateId: template.id,
            serviceOptionId: option.id,
            entityId: entity.id,
            // Not in the file: kept (undefined); null or empty: cleared
            entityVariantId,
          },
        })
      : await this.prisma.service.create({
          data: {
            name: row.name,
            slug,
            sku: row.sku,
            price: row.price,
            priceIsFrom: row.priceIsFrom,
            seoTitle: row.seoTitle,
            seoDescription: row.seoDescription,
            // Not in the file: kept; empty: cleared (its type's is sent)
            descriptionHtml:
              row.descriptionHtml === undefined
                ? undefined
                : row.descriptionHtml || null,
            isActive: row.isActive ?? true,
            availability: row.availability,
            leadTimeDays: row.leadTimeDays,
            durationMinutes: row.durationMinutes,
            durationMaxMinutes: row.durationMaxMinutes,
            ...campaignColumns(row),
            ...(customFields && { customFields }),
            tenantId,
            serviceTemplateId: template.id,
            serviceOptionId: option.id,
            entityId: entity.id,
            entityVariantId,
          },
        });

    // Later rows see the row as written
    lookups.servicesById.set(service.id, service);
    if (existing && existing.slug !== service.slug) {
      lookups.servicesBySlug.delete(existing.slug);
    }
    lookups.servicesBySlug.set(service.slug, service);
    lookups.combinations.move(service, existing);
    return { service, previous: existing };
  }

  /** Everything the rows refer to, one query each. */
  private async loadLookups(
    tenantId: string,
    rows: BulkCreateServiceDto[],
  ): Promise<ImportLookups> {
    const entityCells = distinct(rows.map((row) => row.entity));
    const serviceIds = guids(distinct(rows.map((row) => row.id)));
    const slugs = distinct(rows.map((row) => row.slug || toSlug(row.name)));

    const [templates, entities, services, checkCustomFields] =
      await Promise.all([
        // A tenant has few types: all of them, with their options
        this.prisma.serviceTemplate.findMany({
          where: { tenantId },
          include: { options: serviceOptionsArgs },
        }),
        this.prisma.entity.findMany({
          where: {
            tenantId,
            OR: [
              { id: { in: guids(entityCells) } },
              { slug: { in: entityCells.map((cell) => cell.toLowerCase()) } },
              { name: { in: entityCells, mode: 'insensitive' } },
            ],
          },
          select: { id: true, name: true, slug: true },
        }),
        this.prisma.service.findMany({
          where: {
            tenantId,
            OR: [{ id: { in: serviceIds } }, { slug: { in: slugs } }],
          },
        }),
        this.customFields.changeChecker(tenantId),
      ]);

    const entityIds = entities.map((entity) => entity.id);
    const [variantLinks, combinations] = await Promise.all([
      this.prisma.entityEntityVariant.findMany({
        where: { tenantId, entityId: { in: entityIds } },
        select: {
          entityId: true,
          entityVariant: { select: { id: true, name: true, slug: true } },
        },
      }),
      // Every service of the rows' entities: the combinations rows may collide with
      this.prisma.service.findMany({
        where: { tenantId, entityId: { in: entityIds } },
        select: {
          id: true,
          name: true,
          entityId: true,
          serviceTemplateId: true,
          serviceOptionId: true,
          entityVariantId: true,
        },
      }),
    ]);

    const variantsByEntity = new Map<string, NamedRecord[]>();
    for (const { entityId, entityVariant } of variantLinks) {
      variantsByEntity.set(entityId, [
        ...(variantsByEntity.get(entityId) ?? []),
        { ...entityVariant, handle: entityVariant.slug },
      ]);
    }

    return {
      templates: new RecordIndex(
        templates.map((template) => ({ ...template, handle: template.key })),
      ),
      entities: new RecordIndex(
        entities.map((entity) => ({ ...entity, handle: entity.slug })),
      ),
      variantsByEntity: new Map(
        [...variantsByEntity].map(([entityId, variants]) => [
          entityId,
          new RecordIndex(variants),
        ]),
      ),
      servicesById: new Map(services.map((service) => [service.id, service])),
      servicesBySlug: new Map(
        services.map((service) => [service.slug, service]),
      ),
      combinations: new TakenCombinations(combinations),
      checkCustomFields,
    };
  }
}

// Cells that can be ids, as the database stores them
const guids = (cells: string[]) =>
  cells.filter(isGuid).map((cell) => cell.toLowerCase());

// The non-empty cells of a column, once each
const distinct = (cells: (string | null | undefined)[]) => [
  ...new Set(cells.flatMap((cell) => (cell?.trim() ? [cell.trim()] : []))),
];
