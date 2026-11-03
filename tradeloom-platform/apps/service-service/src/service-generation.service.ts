import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Prisma, ServiceOption, ServiceTemplate } from '@prisma/client';
import {
  getErrorMessage,
  PrismaService,
  serviceName,
  serviceOptionsArgs,
  toServiceSnapshot,
  toSlug,
} from '@app/shared';
import type {
  GenerateServiceRequestDto,
  RenameServicesDto,
  RenameServicesPreview,
  RenameServicesResult,
  ServiceSnapshot,
} from '@app/shared';
import { ServiceEvents } from './service-events';
import { serviceResponseInclude } from './service.service';
import { ServiceIntegrity } from './service-integrity';

type EntityWithVariants = Prisma.EntityGetPayload<{
  include: { entityVariants: { include: { entityVariant: true } } };
}>;

// What a service's name is made of (its type's pattern fills it)
const namingInclude = {
  entity: { select: { name: true } },
  entityVariant: { select: { name: true } },
  serviceTemplate: { select: { name: true, namePattern: true } },
  serviceOption: { select: { label: true } },
} satisfies Prisma.ServiceInclude;

const RENAME_PREVIEW_MAX = 100;

/**
 * Names services from their type's name pattern: generation (entities × types ×
 * options × entity variants) and renaming the services of a type or a device after
 * the pattern or a name changed (docs/design/service-model.md, G6).
 */
@Injectable()
export class ServiceGenerationService {
  private readonly logger = new Logger(ServiceGenerationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: ServiceEvents,
    private readonly integrity: ServiceIntegrity,
  ) {}

  async generate(tenantId: string, dto: GenerateServiceRequestDto) {
    const results = { created: 0, errors: [] as string[] };

    // Fetch all entities with their variants
    const entities = await this.prisma.entity.findMany({
      where: { id: { in: dto.entityIds }, tenantId },
      include: {
        entityVariants: {
          where: { tenantId },
          include: { entityVariant: true },
        },
      },
    });

    // Fetch all templates with their options
    const templates = await this.prisma.serviceTemplate.findMany({
      where: { id: { in: dto.templateIds }, tenantId },
      include: { options: serviceOptionsArgs },
    });

    // Validate all entities and templates exist
    if (entities.length !== dto.entityIds.length) {
      throw new BadRequestException('One or more entities not found');
    }
    if (templates.length !== dto.templateIds.length) {
      throw new BadRequestException('One or more templates not found');
    }

    // Generate services for each combination
    for (const entity of entities) {
      // The ids come from the client: only the entity's own variants may be linked
      const requestedEntityVariantIds =
        dto.entityVariantSelections?.[entity.id] || [];
      const linkedEntityVariantIds = new Set(
        entity.entityVariants.map((link) => link.entityVariant.id),
      );
      const selectedEntityVariantIds = requestedEntityVariantIds.filter((id) =>
        linkedEntityVariantIds.has(id),
      );
      const unlinkedCount =
        requestedEntityVariantIds.length - selectedEntityVariantIds.length;
      if (unlinkedCount > 0) {
        results.errors.push(
          `Entity "${entity.name}": ${unlinkedCount} selected entity variant(s) not linked to it`,
        );
        // Generating without a variant instead would create services nobody chose
        if (selectedEntityVariantIds.length === 0) continue;
      }

      for (const template of templates) {
        // A template with several options makes one service per selected option
        // (only its own, active ones); one with a single option needs no choice
        let options: ServiceOption[] = template.options;
        if (template.options.length > 1) {
          const selectedOptionIds = dto.optionSelections?.[template.id] || [];
          options = template.options.filter(
            (option) =>
              option.isActive && selectedOptionIds.includes(option.id),
          );
          if (options.length === 0) {
            results.errors.push(
              `Template "${template.name}" has variants but no variant options selected`,
            );
            continue;
          }
        }
        // ...times each selected entity variant, if any
        const entityVariantIds: (string | undefined)[] =
          selectedEntityVariantIds.length > 0
            ? selectedEntityVariantIds
            : [undefined];

        // Each combination on its own: one that already exists must not stop the rest
        for (const entityVariantId of entityVariantIds) {
          for (const option of options) {
            try {
              await this.createGeneratedService(
                tenantId,
                entity,
                template,
                option,
                entityVariantId,
                dto.price,
                dto.currency,
              );
              results.created++;
            } catch (err) {
              results.errors.push(
                `Entity "${entity.name}" + Template "${template.name}": ${getErrorMessage(
                  err,
                )}`,
              );
            }
          }
        }
      }
    }

    return results;
  }

  private async createGeneratedService(
    tenantId: string,
    entity: EntityWithVariants,
    template: ServiceTemplate,
    option: ServiceOption,
    entityVariantId?: string,
    price?: number | null,
    currency?: string,
  ) {
    // Named from the type's pattern (an unnamed option or no variant adds nothing)
    const entityVariantName = entityVariantId
      ? entity.entityVariants.find(
          (ev) => ev.entityVariant.id === entityVariantId,
        )?.entityVariant.name
      : undefined;
    const name = serviceName(template.namePattern, {
      entity_name: entity.name,
      entity_variant_name: entityVariantName,
      template_name: template.name,
      variant_name: option.label ?? undefined,
    });
    const slug = toSlug(name);

    // The same combination under another name (a renamed entity or option) is a duplicate too
    await this.integrity.assertCombinationFree(tenantId, {
      entityId: entity.id,
      serviceTemplateId: template.id,
      serviceOptionId: option.id,
      entityVariantId: entityVariantId ?? null,
    });
    const existing = await this.prisma.service.findUnique({
      where: { tenantId_slug: { tenantId, slug } },
    });

    if (existing) {
      throw new BadRequestException(
        `Service with slug "${slug}" already exists`,
      );
    }

    // Create the service
    const service = await this.prisma.service.create({
      data: {
        name,
        slug,
        // No price: not offered on the store until one is set
        price: price ?? null,
        currency: currency ?? 'SEK',
        isActive: true,
        tenant: { connect: { id: tenantId } },
        serviceTemplate: { connect: { id: template.id } },
        serviceOption: { connect: { id: option.id } },
        entity: { connect: { id: entity.id } },
        ...(entityVariantId && {
          entityVariant: { connect: { id: entityVariantId } },
        }),
      },
      include: serviceResponseInclude,
    });

    // Emit sync event for generated service
    await this.events.publish(tenantId, service, 'created');

    return service;
  }

  /** What a rename would change: the total and the first changes, by name. */
  async renamePreview(
    tenantId: string,
    dto: RenameServicesDto,
  ): Promise<RenameServicesPreview> {
    const changes = await this.renames(tenantId, dto);
    return {
      total: changes.length,
      changes: changes
        .slice(0, RENAME_PREVIEW_MAX)
        .map(({ row, newName, newSlug }) => ({
          id: row.id,
          name: row.name,
          newName,
          slug: row.slug,
          newSlug,
        })),
    };
  }

  /**
   * Names the services of a type or a device from their type's pattern again; their
   * slugs too when asked (the store keeps the old URL as a redirect). A service whose
   * new slug another service has is skipped and named in the result.
   */
  async rename(
    tenantId: string,
    dto: RenameServicesDto,
  ): Promise<RenameServicesResult> {
    const changes = await this.renames(tenantId, dto);
    const before = new Map<string, ServiceSnapshot>();
    const skipped: string[] = [];
    // One by one: a slug another service has must not stop the rest
    for (const { row, newName, newSlug } of changes) {
      try {
        await this.prisma.service.updateMany({
          where: { tenantId, id: row.id },
          data: { name: newName, slug: newSlug },
        });
        before.set(row.id, toServiceSnapshot(row));
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          skipped.push(
            `${row.name}: another service has the slug "${newSlug}"`,
          );
          continue;
        }
        throw error;
      }
    }
    // Like an edit: each renamed service syncs with its row before
    await this.events.publishBulk(tenantId, [], before);
    this.logger.log({
      event: 'services_renamed',
      tenantId,
      renamed: before.size,
      skipped: skipped.length,
    });
    return { renamed: before.size, skipped };
  }

  // The services in scope whose name (or slug, when asked) the pattern changes
  private async renames(tenantId: string, dto: RenameServicesDto) {
    const rows = await this.prisma.service.findMany({
      where: {
        tenantId,
        ...(dto.serviceTemplateId && {
          serviceTemplateId: dto.serviceTemplateId,
        }),
        ...(dto.entityId && { entityId: dto.entityId }),
      },
      include: namingInclude,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return rows.flatMap((row) => {
      const newName = serviceName(row.serviceTemplate.namePattern, {
        entity_name: row.entity.name,
        entity_variant_name: row.entityVariant?.name,
        template_name: row.serviceTemplate.name,
        variant_name: row.serviceOption.label ?? undefined,
      });
      const newSlug = dto.slugs ? toSlug(newName) : row.slug;
      return newName !== row.name || newSlug !== row.slug
        ? [{ row, newName, newSlug }]
        : [];
    });
  }
}
