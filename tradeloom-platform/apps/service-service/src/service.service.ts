import {
  Injectable,
  BadRequestException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  getErrorMessage,
  getErrorStack,
  EventBusService,
  PrismaService,
  toSlug,
  capped,
  MAX_LIST_RESULTS,
  pageArgs,
  toPage,
} from '@app/shared';
import type {
  BulkImportServicesDto,
  CreateServiceDto,
  GenerateServiceRequestDto,
  ServiceQuery,
  UpdateServiceDto,
} from '@app/shared';
import { Prisma, ServiceTemplate } from '@prisma/client';

interface VariantSchemaOption {
  key: string;
  label?: string;
  active?: boolean;
}

interface VariantSchema {
  type?: string;
  key?: string;
  label?: string;
  options?: VariantSchemaOption[];
}

// Relations loaded for services before emitting sync events
const serviceEventInclude = {
  serviceTemplate: true,
  entity: {
    include: {
      entityType: true,
      parent: { select: { id: true, name: true, slug: true, image: true } },
    },
  },
  entityVariant: true,
} satisfies Prisma.ServiceInclude;

// Relations returned with a service by the read endpoints
const serviceListInclude = {
  serviceTemplate: true,
  entity: true,
  entityVariant: true,
} satisfies Prisma.ServiceInclude;

type ServiceWithEventRelations = Prisma.ServiceGetPayload<{
  include: typeof serviceEventInclude;
}>;

type EntityWithVariants = Prisma.EntityGetPayload<{
  include: { entityVariants: { include: { entityVariant: true } } };
}>;

@Injectable()
export class ServiceService {
  private readonly logger = new Logger(ServiceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventBusService: EventBusService,
  ) {}

  private getValidVariantKeys(variantSchema: unknown): string[] {
    if (!variantSchema || typeof variantSchema !== 'object') {
      return [];
    }
    const schema = variantSchema as VariantSchema;
    if (!schema.options || !Array.isArray(schema.options)) {
      return [];
    }
    return schema.options
      .filter((opt) => opt.active !== false)
      .map((opt) => opt.key);
  }

  // The ids come from the client: connect() alone would link another tenant's
  // template, entity or variant and return its data in the response and sync event.
  private async verifyRelationsBelongToTenant(
    tenantId: string,
    ids: {
      serviceTemplateId?: string;
      entityId?: string;
      entityVariantId?: string | null;
    },
  ): Promise<ServiceTemplate | null> {
    const [template, entity, entityVariant] = await Promise.all([
      ids.serviceTemplateId
        ? this.prisma.serviceTemplate.findFirst({
            where: { id: ids.serviceTemplateId, tenantId },
          })
        : null,
      ids.entityId
        ? this.prisma.entity.findFirst({
            where: { id: ids.entityId, tenantId },
            select: { id: true },
          })
        : null,
      ids.entityVariantId
        ? this.prisma.entityVariant.findFirst({
            where: { id: ids.entityVariantId, tenantId },
            select: { id: true },
          })
        : null,
    ]);
    if (ids.serviceTemplateId && !template) {
      throw new NotFoundException('Service template not found');
    }
    if (ids.entityId && !entity) {
      throw new NotFoundException('Entity not found');
    }
    if (ids.entityVariantId && !entityVariant) {
      throw new NotFoundException('Entity variant not found');
    }
    return template;
  }

  async create(tenantId: string, dto: CreateServiceDto) {
    const slug = dto.slug || toSlug(dto.name);
    const template = await this.verifyRelationsBelongToTenant(tenantId, dto);

    // Validate variantKey against template's variant schema
    if (dto.variantKey) {
      if (template && template.hasVariants && template.variantSchema) {
        const validKeys = this.getValidVariantKeys(template.variantSchema);
        if (validKeys.length > 0 && !validKeys.includes(dto.variantKey)) {
          throw new BadRequestException(
            `Invalid variantKey "${dto.variantKey}". Valid options: ${validKeys.join(', ')}`,
          );
        }
      }
    }

    const service = await this.prisma.service.create({
      data: {
        name: dto.name,
        slug,
        sku: dto.sku,
        variantKey: dto.variantKey,
        price: dto.price,
        currency: dto.currency ?? 'SEK',
        seoTitle: dto.seoTitle,
        seoDescription: dto.seoDescription,
        image: dto.image,
        icon: dto.icon,
        isActive: dto.isActive ?? true,
        tenant: { connect: { id: tenantId } },
        serviceTemplate: { connect: { id: dto.serviceTemplateId } },
        entity: { connect: { id: dto.entityId } },
        ...(dto.entityVariantId && {
          entityVariant: { connect: { id: dto.entityVariantId } },
        }),
      },
      include: serviceEventInclude,
    });

    // Emit sync event
    await this.emitServiceEvent(tenantId, service, 'created');

    return service;
  }

  async findPage(tenantId: string, query: ServiceQuery) {
    const where: Prisma.ServiceWhereInput = {
      tenantId,
      ...(query.serviceTemplateId && {
        serviceTemplateId: query.serviceTemplateId,
      }),
      ...(query.entityId && { entityId: query.entityId }),
      ...(query.isActive !== undefined && { isActive: query.isActive }),
      ...(query.search && {
        OR: (['name', 'slug', 'sku'] as const).map((field) => ({
          [field]: { contains: query.search, mode: 'insensitive' as const },
        })),
      }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.service.findMany({
        where,
        include: serviceListInclude,
        // id breaks createdAt ties so rows cannot move between pages
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.service.count({ where }),
    ]);
    return toPage(rows, total, query);
  }

  async findOne(tenantId: string, id: string) {
    const service = await this.prisma.service.findFirst({
      where: { id, tenantId },
      include: serviceListInclude,
    });
    if (!service) {
      throw new NotFoundException('Service not found');
    }
    return service;
  }

  async findBySlug(tenantId: string, slug: string) {
    const service = await this.prisma.service.findUnique({
      where: { tenantId_slug: { tenantId, slug } },
      include: serviceListInclude,
    });
    if (!service) {
      throw new NotFoundException('Service not found');
    }
    return service;
  }

  async findByEntity(tenantId: string, entityId: string) {
    return capped(
      await this.prisma.service.findMany({
        where: { tenantId, entityId },
        include: serviceListInclude,
        orderBy: { createdAt: 'desc' },
        take: MAX_LIST_RESULTS,
      }),
      'service.findByEntity',
    );
  }

  async findByTemplate(tenantId: string, serviceTemplateId: string) {
    return capped(
      await this.prisma.service.findMany({
        where: { tenantId, serviceTemplateId },
        include: serviceListInclude,
        orderBy: { createdAt: 'desc' },
        take: MAX_LIST_RESULTS,
      }),
      'service.findByTemplate',
    );
  }

  async update(tenantId: string, id: string, dto: UpdateServiceDto) {
    const existing = await this.prisma.service.findFirst({
      where: { id, tenantId },
      include: { serviceTemplate: true },
    });
    if (!existing) {
      throw new NotFoundException('Service not found');
    }

    const newTemplate = await this.verifyRelationsBelongToTenant(tenantId, dto);

    // Validate variantKey against template's variant schema
    if (dto.variantKey !== undefined) {
      const template = newTemplate ?? existing.serviceTemplate;

      if (template && template.hasVariants && template.variantSchema) {
        const validKeys = this.getValidVariantKeys(template.variantSchema);
        if (
          dto.variantKey &&
          validKeys.length > 0 &&
          !validKeys.includes(dto.variantKey)
        ) {
          throw new BadRequestException(
            `Invalid variantKey "${dto.variantKey}". Valid options: ${validKeys.join(', ')}`,
          );
        }
      }
    }

    const service = await this.prisma.service.update({
      where: { id },
      data: {
        ...(dto.name && { name: dto.name }),
        ...(dto.slug && { slug: dto.slug }),
        ...(dto.sku !== undefined && { sku: dto.sku }),
        ...(dto.variantKey !== undefined && { variantKey: dto.variantKey }),
        ...(dto.price !== undefined && { price: dto.price }),
        ...(dto.currency !== undefined && { currency: dto.currency }),
        ...(dto.seoTitle !== undefined && { seoTitle: dto.seoTitle }),
        ...(dto.seoDescription !== undefined && {
          seoDescription: dto.seoDescription,
        }),
        ...(dto.image !== undefined && { image: dto.image }),
        ...(dto.icon !== undefined && { icon: dto.icon }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
        ...(dto.serviceTemplateId && {
          serviceTemplate: { connect: { id: dto.serviceTemplateId } },
        }),
        ...(dto.entityId && { entity: { connect: { id: dto.entityId } } }),
        ...(dto.entityVariantId !== undefined && {
          entityVariant: dto.entityVariantId
            ? { connect: { id: dto.entityVariantId } }
            : { disconnect: true },
        }),
      },
      include: serviceEventInclude,
    });

    // Emit sync event
    await this.emitServiceEvent(tenantId, service, 'updated');

    return service;
  }

  async delete(tenantId: string, id: string) {
    const existing = await this.prisma.service.findFirst({
      where: { id, tenantId },
    });
    if (!existing) {
      throw new NotFoundException('Service not found');
    }

    await this.prisma.service.delete({
      where: { id },
    });

    // Emit delete event
    await this.eventBusService.publishServiceEvent({
      tenantId,
      resourceType: 'service',
      resourceId: id,
      action: 'deleted',
      timestamp: new Date(),
      data: null,
    });

    return { success: true };
  }

  async bulkImport(tenantId: string, dto: BulkImportServicesDto) {
    const results: { created: number; updated: number; errors: string[] } = {
      created: 0,
      updated: 0,
      errors: [],
    };

    const createdServiceIds: string[] = [];
    const updatedServiceIds: string[] = [];

    for (const service of dto.services) {
      try {
        const slug = service.slug || toSlug(service.name);

        // Find service template by name (primary) or key (fallback for backwards compatibility)
        let template = await this.prisma.serviceTemplate.findFirst({
          where: {
            tenantId,
            name: { equals: service.serviceTemplate, mode: 'insensitive' },
          },
        });
        if (!template) {
          // Fallback to key lookup
          template = await this.prisma.serviceTemplate.findFirst({
            where: {
              tenantId,
              key: { equals: service.serviceTemplate, mode: 'insensitive' },
            },
          });
        }
        if (!template) {
          results.errors.push(
            `Service "${service.name}": Template "${service.serviceTemplate}" not found`,
          );
          continue;
        }

        // Resolve service variant (label) to variantKey
        let variantKey: string | undefined;
        if (
          service.serviceVariant &&
          template.hasVariants &&
          template.variantSchema
        ) {
          const schema = template.variantSchema as VariantSchema;
          if (schema.options && Array.isArray(schema.options)) {
            // Find variant option by label or key (case-insensitive)
            const option = schema.options.find(
              (opt) =>
                opt.active !== false &&
                (opt.label?.toLowerCase() ===
                  service.serviceVariant?.toLowerCase() ||
                  opt.key.toLowerCase() ===
                    service.serviceVariant?.toLowerCase()),
            );
            if (option) {
              variantKey = option.key;
            } else {
              const validLabels = schema.options
                .filter((opt) => opt.active !== false)
                .map((opt) => opt.label || opt.key);
              results.errors.push(
                `Service "${service.name}": Invalid service variant "${service.serviceVariant}". Valid options: ${validLabels.join(', ')}`,
              );
              continue;
            }
          }
        }

        // Find entity by name
        const entity = await this.prisma.entity.findFirst({
          where: {
            tenantId,
            name: { equals: service.entity, mode: 'insensitive' },
          },
        });
        if (!entity) {
          results.errors.push(
            `Service "${service.name}": Entity "${service.entity}" not found`,
          );
          continue;
        }

        // Find entity variant by name (optional)
        let entityVariantId: string | null = null;
        if (service.entityVariant) {
          const entityVariant = await this.prisma.entityVariant.findFirst({
            where: {
              tenantId,
              name: { equals: service.entityVariant, mode: 'insensitive' },
            },
          });
          if (!entityVariant) {
            results.errors.push(
              `Service "${service.name}": Entity variant "${service.entityVariant}" not found`,
            );
            continue;
          }
          entityVariantId = entityVariant.id;
        }

        // Check if service with this slug already exists
        const existing = await this.prisma.service.findUnique({
          where: { tenantId_slug: { tenantId, slug } },
        });

        if (existing) {
          // Update existing service
          await this.prisma.service.update({
            where: { id: existing.id },
            data: {
              name: service.name,
              slug,
              sku: service.sku,
              variantKey,
              price: service.price,
              currency: service.currency ?? 'SEK',
              seoTitle: service.seoTitle,
              seoDescription: service.seoDescription,
              image: service.image,
              icon: service.icon,
              isActive: service.isActive ?? true,
              serviceTemplate: { connect: { id: template.id } },
              entity: { connect: { id: entity.id } },
              ...(entityVariantId
                ? { entityVariant: { connect: { id: entityVariantId } } }
                : { entityVariant: { disconnect: true } }),
            },
          });
          updatedServiceIds.push(existing.id);
          results.updated++;
        } else {
          // Create new service
          const created = await this.prisma.service.create({
            data: {
              name: service.name,
              slug,
              sku: service.sku,
              variantKey,
              price: service.price,
              currency: service.currency ?? 'SEK',
              seoTitle: service.seoTitle,
              seoDescription: service.seoDescription,
              image: service.image,
              icon: service.icon,
              isActive: service.isActive ?? true,
              tenant: { connect: { id: tenantId } },
              serviceTemplate: { connect: { id: template.id } },
              entity: { connect: { id: entity.id } },
              ...(entityVariantId && {
                entityVariant: { connect: { id: entityVariantId } },
              }),
            },
          });
          createdServiceIds.push(created.id);
          results.created++;
        }
      } catch (err) {
        results.errors.push(
          `Service "${service.name}": ${getErrorMessage(err)}`,
        );
      }
    }

    // Emit events for created/updated services asynchronously
    void this.emitBulkServiceEvents(
      tenantId,
      createdServiceIds,
      updatedServiceIds,
    ).catch((error) =>
      this.logger.error(
        `Failed to emit sync events after bulk import of services: ${getErrorMessage(error)}`,
        getErrorStack(error),
      ),
    );

    return results;
  }

  /**
   * Emit events for bulk imported services (async, non-blocking)
   */
  private async emitBulkServiceEvents(
    tenantId: string,
    createdServiceIds: string[],
    updatedServiceIds: string[],
  ): Promise<void> {
    const allServiceIds = [...createdServiceIds, ...updatedServiceIds];

    if (allServiceIds.length === 0) return;

    const servicesWithRelations = await this.prisma.service.findMany({
      where: { id: { in: allServiceIds } },
      include: serviceEventInclude,
    });

    const createdServiceIdSet = new Set(createdServiceIds);

    for (const service of servicesWithRelations) {
      const action = createdServiceIdSet.has(service.id)
        ? 'created'
        : 'updated';
      await this.emitServiceEvent(tenantId, service, action).catch((err) => {
        this.logger.warn(
          `Failed to emit bulk ${action} event for service ${service.id}`,
          err,
        );
      });
    }
  }

  async generate(tenantId: string, dto: GenerateServiceRequestDto) {
    const results = { created: 0, errors: [] as string[] };

    // Fetch all entities with their variants
    const entities = await this.prisma.entity.findMany({
      where: { id: { in: dto.entityIds }, tenantId },
      include: {
        entityVariants: {
          include: { entityVariant: true },
        },
      },
    });

    // Fetch all templates
    const templates = await this.prisma.serviceTemplate.findMany({
      where: { id: { in: dto.templateIds }, tenantId },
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
      // Get selected entity variants for this entity
      const selectedEntityVariantIds =
        dto.entityVariantSelections?.[entity.id] || [];

      for (const template of templates) {
        try {
          // If template has variants, generate one service per selected variant option
          if (template.hasVariants && template.variantSchema) {
            const schema = template.variantSchema as VariantSchema;
            const selectedVariantKeys =
              dto.variantSelections?.[template.id] || [];

            if (selectedVariantKeys.length === 0) {
              results.errors.push(
                `Template "${template.name}" has variants but no variant options selected`,
              );
              continue;
            }

            // Get valid variant options
            const validOptions = (schema.options || []).filter(
              (opt) =>
                opt.active !== false && selectedVariantKeys.includes(opt.key),
            );

            // If entity has selected variants, create one service per entity variant + template variant combination
            if (selectedEntityVariantIds.length > 0) {
              for (const entityVariantId of selectedEntityVariantIds) {
                for (const option of validOptions) {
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
                }
              }
            } else {
              // No entity variants selected, create one service per template variant
              for (const option of validOptions) {
                await this.createGeneratedService(
                  tenantId,
                  entity,
                  template,
                  option,
                  undefined,
                  dto.price,
                  dto.currency,
                );
                results.created++;
              }
            }
          } else {
            // No template variants, create single service per entity variant (if any)
            if (selectedEntityVariantIds.length > 0) {
              for (const entityVariantId of selectedEntityVariantIds) {
                await this.createGeneratedService(
                  tenantId,
                  entity,
                  template,
                  null,
                  entityVariantId,
                  dto.price,
                  dto.currency,
                );
                results.created++;
              }
            } else {
              // No variants at all, create single service
              await this.createGeneratedService(
                tenantId,
                entity,
                template,
                null,
                undefined,
                dto.price,
                dto.currency,
              );
              results.created++;
            }
          }
        } catch (err) {
          results.errors.push(
            `Entity "${entity.name}" + Template "${template.name}": ${getErrorMessage(
              err,
            )}`,
          );
        }
      }
    }

    return results;
  }

  private async createGeneratedService(
    tenantId: string,
    entity: EntityWithVariants,
    template: ServiceTemplate,
    variantOption: VariantSchemaOption | null,
    entityVariantId?: string,
    price?: number | null,
    currency?: string,
  ) {
    // Build service name: entity.name entity_variant.name (if any) template.name variant_option.label
    const nameParts = [entity.name];

    // Add entity variant name if provided
    if (entityVariantId) {
      const entityVariant = entity.entityVariants.find(
        (ev) => ev.entityVariant.id === entityVariantId,
      );
      if (entityVariant) {
        nameParts.push(entityVariant.entityVariant.name);
      }
    }

    // Add template name
    nameParts.push(template.name);

    // Add variant option label if present
    if (variantOption) {
      nameParts.push(variantOption.label || variantOption.key);
    }

    const name = nameParts.join(' ');
    const slug = toSlug(name);

    // Check if service already exists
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
        variantKey: variantOption?.key,
        price: price ?? 0,
        currency: currency ?? 'SEK',
        isActive: true,
        tenant: { connect: { id: tenantId } },
        serviceTemplate: { connect: { id: template.id } },
        entity: { connect: { id: entity.id } },
        ...(entityVariantId && {
          entityVariant: { connect: { id: entityVariantId } },
        }),
      },
      include: serviceEventInclude,
    });

    // Emit sync event for generated service
    await this.emitServiceEvent(tenantId, service, 'created');

    return service;
  }

  /**
   * Extract variant label from variantSchema.options using variantKey.
   * Supports both array format: [{ key: "k1", label: "L1" }]
   * and object format: { k1: { label: "L1" } } or { k1: { Label: "L1" } }
   */
  private getVariantLabel(
    variantKey: string | null | undefined,
    variantSchema: unknown,
  ): string {
    if (!variantKey) return '';

    const schema = variantSchema as
      | {
          options?:
            | Array<{ key: string; label?: string }>
            | Record<string, { label?: string; Label?: string }>;
        }
      | null
      | undefined;

    if (!schema?.options) return variantKey;

    // Handle array format: [{ key: "k1", label: "L1" }]
    if (Array.isArray(schema.options)) {
      const option = schema.options.find((opt) => opt.key === variantKey);
      return option?.label || variantKey;
    }

    // Handle object format: { k1: { label: "L1" } } or { k1: { Label: "L1" } }
    if (typeof schema.options === 'object') {
      const option = schema.options[variantKey];
      return option?.label || option?.Label || variantKey;
    }

    return variantKey;
  }

  /**
   * Helper method to emit service sync events
   */
  private async emitServiceEvent(
    tenantId: string,
    service: ServiceWithEventRelations,
    action: 'created' | 'updated',
  ): Promise<void> {
    try {
      // Compute variantLabel from variantSchema.options[variantKey]
      const variantLabel = this.getVariantLabel(
        service.variantKey,
        service.serviceTemplate?.variantSchema,
      );

      // Fetch related services (same entity + same entityVariant, excluding current)
      const relatedServices = await this.getRelatedServices(
        tenantId,
        service.id,
        service.entityId,
        service.entityVariantId,
      );

      await this.eventBusService.publishServiceEvent({
        tenantId,
        resourceType: 'service',
        resourceId: service.id,
        action,
        timestamp: new Date(),
        data: {
          id: service.id,
          name: service.name,
          slug: service.slug,
          sku: service.sku,
          variantKey: service.variantKey,
          variantLabel,
          price: service.price != null ? Number(service.price) : null,
          currency: service.currency,
          seoTitle: service.seoTitle,
          seoDescription: service.seoDescription,
          image: service.image,
          icon: service.icon,
          isActive: service.isActive,
          entity: {
            id: service.entity.id,
            name: service.entity.name,
            slug: service.entity.slug,
            image: service.entity.image,
            entityType: service.entity.entityType
              ? {
                  id: service.entity.entityType.id,
                  key: service.entity.entityType.key,
                  label: service.entity.entityType.label,
                }
              : null,
            parent: service.entity.parent
              ? {
                  id: service.entity.parent.id,
                  name: service.entity.parent.name,
                  slug: service.entity.parent.slug,
                  image: service.entity.parent.image,
                }
              : null,
          },
          entityVariant: service.entityVariant
            ? {
                id: service.entityVariant.id,
                name: service.entityVariant.name,
                slug: service.entityVariant.slug,
              }
            : null,
          serviceTemplate: {
            id: service.serviceTemplate.id,
            key: service.serviceTemplate.key,
            name: service.serviceTemplate.name,
            slug: service.serviceTemplate.slug,
            isPrimary: service.serviceTemplate.isPrimary,
            hasVariants: service.serviceTemplate.hasVariants,
            description: service.serviceTemplate.description as Record<
              string,
              unknown
            >,
            variantSchema: service.serviceTemplate.variantSchema as Record<
              string,
              unknown
            > | null,
            ui: service.serviceTemplate.ui as Record<string, unknown>,
            metadata: service.serviceTemplate.metadata as Record<
              string,
              unknown
            >,
          },
          relatedServices,
        },
      });
    } catch (error) {
      this.logger.error(
        `Failed to emit service ${action} event for ${service.id}`,
        error,
      );
      // Don't throw - event emission failure shouldn't fail the main operation
    }
  }

  /**
   * Fetch related services — same entity + same entityVariant, excluding the given service.
   * Sorted by serviceTemplate.position desc, then variant option position desc.
   */
  private async getRelatedServices(
    tenantId: string,
    serviceId: string,
    entityId: string,
    entityVariantId: string | null,
  ) {
    const related = await this.prisma.service.findMany({
      where: {
        tenantId,
        entityId,
        entityVariantId: entityVariantId ?? null,
        id: { not: serviceId },
      },
      select: {
        id: true,
        name: true,
        slug: true,
        sku: true,
        variantKey: true,
        price: true,
        currency: true,
        image: true,
        isActive: true,
        serviceTemplate: {
          select: {
            id: true,
            key: true,
            name: true,
            position: true,
            variantSchema: true,
          },
        },
      },
    });

    // Sort by serviceTemplate.position desc, then variant option position desc
    related.sort((a, b) => {
      const templatePosA = a.serviceTemplate?.position ?? 0;
      const templatePosB = b.serviceTemplate?.position ?? 0;
      if (templatePosB !== templatePosA) {
        return templatePosB - templatePosA;
      }
      const variantPosA = this.getVariantOptionPosition(
        a.variantKey,
        a.serviceTemplate?.variantSchema,
      );
      const variantPosB = this.getVariantOptionPosition(
        b.variantKey,
        b.serviceTemplate?.variantSchema,
      );
      return variantPosB - variantPosA;
    });

    return related.map((s) => ({
      ...s,
      price: s.price ? Number(s.price) : null,
    }));
  }

  /**
   * Extract variant option position from variantSchema.options using variantKey.
   */
  private getVariantOptionPosition(
    variantKey: string | null | undefined,
    variantSchema: unknown,
  ): number {
    if (!variantKey) return 0;

    const schema = variantSchema as
      | {
          options?:
            | Array<{ key: string; position?: number }>
            | Record<string, { position?: number }>;
        }
      | null
      | undefined;

    if (!schema?.options) return 0;

    if (Array.isArray(schema.options)) {
      const option = schema.options.find((opt) => opt.key === variantKey);
      return option?.position ?? 0;
    }

    if (typeof schema.options === 'object') {
      const option = schema.options[variantKey];
      return option?.position ?? 0;
    }

    return 0;
  }
}
