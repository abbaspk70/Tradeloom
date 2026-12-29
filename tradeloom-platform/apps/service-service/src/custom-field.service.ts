import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CustomField, Prisma } from '@prisma/client';
import {
  applyCustomFieldChanges,
  capped,
  customFieldProblems,
  EventBusService,
  MAX_LIST_RESULTS,
  PrismaService,
  serviceSnapshotSelect,
  toServiceSnapshot,
  apiError,
} from '@app/shared';
import type {
  CreateCustomFieldDto,
  CustomFieldDefinition,
  CustomFieldChanges,
  CustomFieldScope,
  CustomFieldUsage,
  CustomFieldValues,
  UpdateCustomFieldDto,
} from '@app/shared';
import { ServiceEvents } from './service-events';

// Records whose customFields hold the key (jsonb_exists is the `?` operator)
const holdsKey = (key: string) =>
  Prisma.sql`jsonb_exists("customFields", ${key})`;

/**
 * The tenant's custom fields: definitions for values repair types and repairs carry
 * in their customFields maps, and the check every write of those values passes.
 */
@Injectable()
export class CustomFieldService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventBus: EventBusService,
    private readonly events: ServiceEvents,
  ) {}

  async findAll(tenantId: string): Promise<CustomField[]> {
    return capped(
      await this.prisma.customField.findMany({
        where: { tenantId },
        orderBy: [{ position: 'desc' }, { id: 'asc' }],
        take: MAX_LIST_RESULTS,
      }),
      'custom-field.findAll',
    );
  }

  async findOne(tenantId: string, id: string): Promise<CustomField> {
    const field = await this.prisma.customField.findFirst({
      where: { id, tenantId },
    });
    if (!field) throw new NotFoundException(apiError('customFieldNotFound'));
    return field;
  }

  async create(tenantId: string, dto: CreateCustomFieldDto) {
    const last = await this.prisma.customField.aggregate({
      where: { tenantId },
      _max: { position: true },
    });
    // A key already in use is a 409 (P2002)
    return this.prisma.customField.create({
      data: {
        tenantId,
        key: dto.key,
        label: dto.label,
        appliesTo: dto.appliesTo,
        type: dto.type,
        position: (last._max.position ?? -1) + 1,
      },
    });
  }

  // Only the label changes: stored values and mappings use the key
  async update(tenantId: string, id: string, dto: UpdateCustomFieldDto) {
    await this.findOne(tenantId, id);
    return this.prisma.customField.update({
      where: { id },
      data: { ...(dto.label !== undefined && { label: dto.label }) },
    });
  }

  async reorder(tenantId: string, ids: string[]) {
    await this.prisma.$transaction(
      ids.map((id, index) =>
        this.prisma.customField.updateMany({
          where: { id, tenantId },
          data: { position: ids.length - 1 - index },
        }),
      ),
    );
    return this.findAll(tenantId);
  }

  async usage(tenantId: string, id: string): Promise<CustomFieldUsage> {
    const field = await this.findOne(tenantId, id);
    const [templates, services] = await Promise.all([
      this.prisma.$queryRaw<[{ count: number }]>`
        SELECT count(*)::int AS count FROM "ServiceTemplate"
        WHERE "tenantId" = ${tenantId} AND ${holdsKey(field.key)}`,
      this.prisma.$queryRaw<[{ count: number }]>`
        SELECT count(*)::int AS count FROM "Service"
        WHERE "tenantId" = ${tenantId} AND ${holdsKey(field.key)}`,
    ]);
    return {
      serviceTemplates: templates[0].count,
      services: services[0].count,
    };
  }

  /**
   * Deleting a field clears its values from every repair type and repair, so one in
   * use needs `cascade`. The repairs that showed a value are re-synced after.
   */
  async delete(tenantId: string, id: string, cascade: boolean) {
    const field = await this.findOne(tenantId, id);
    const usage = await this.usage(tenantId, id);
    const used = usage.serviceTemplates + usage.services;
    if (used > 0 && !cascade) {
      throw new ConflictException(
        apiError('customFieldInUse', {
          types: usage.serviceTemplates,
          services: usage.services,
        }),
      );
    }

    // Read before the delete: what changes, and the repairs' snapshots
    const [templateIds, serviceIds] = await Promise.all([
      this.prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM "ServiceTemplate"
        WHERE "tenantId" = ${tenantId} AND ${holdsKey(field.key)}`,
      this.prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM "Service"
        WHERE "tenantId" = ${tenantId} AND ${holdsKey(field.key)}`,
    ]);
    const [templates, services] = await Promise.all([
      this.prisma.serviceTemplate.findMany({
        where: { tenantId, id: { in: templateIds.map((row) => row.id) } },
        select: { id: true, customFields: true },
      }),
      this.prisma.service.findMany({
        where: { tenantId, id: { in: serviceIds.map((row) => row.id) } },
        select: { id: true, ...serviceSnapshotSelect },
      }),
    ]);
    await this.prisma.$transaction([
      this.prisma.$executeRaw`
        UPDATE "ServiceTemplate" SET "customFields" = "customFields" - ${field.key}
        WHERE "tenantId" = ${tenantId} AND ${holdsKey(field.key)}`,
      this.prisma.$executeRaw`
        UPDATE "Service" SET "customFields" = "customFields" - ${field.key}
        WHERE "tenantId" = ${tenantId} AND ${holdsKey(field.key)}`,
      this.prisma.customField.deleteMany({ where: { id, tenantId } }),
    ]);

    // A repair type's repairs send its values; a repair sends its own
    for (const template of templates) {
      await this.eventBus.publishLookupChange(
        tenantId,
        'serviceTemplate',
        template,
        {
          customFields: applyCustomFieldChanges(template.customFields, {
            [field.key]: null,
          }),
        },
      );
    }
    await this.events.publishBulk(
      tenantId,
      [],
      new Map(services.map((row) => [row.id, toServiceSnapshot(row)])),
    );
    return { success: true };
  }

  /**
   * A record's values after the changes, checked against the tenant's fields:
   * 400 naming every unknown key or wrong type (one message, so imports can report it).
   */
  async applyChanges(
    tenantId: string,
    current: unknown,
    changes: CustomFieldChanges | undefined,
    target: CustomFieldScope,
  ): Promise<CustomFieldValues | undefined> {
    if (!changes) return undefined;
    return checkedChanges(
      await this.definitions(tenantId),
      current,
      changes,
      target,
    );
  }

  /** applyChanges for many records (imports): the tenant's fields are read once. */
  async changeChecker(tenantId: string) {
    const definitions = await this.definitions(tenantId);
    return (
      current: unknown,
      changes: CustomFieldChanges | undefined,
      target: CustomFieldScope,
    ): CustomFieldValues | undefined =>
      changes && checkedChanges(definitions, current, changes, target);
  }

  private definitions(tenantId: string): Promise<CustomFieldDefinition[]> {
    return this.prisma.customField.findMany({
      where: { tenantId },
      select: { key: true, appliesTo: true, type: true },
    });
  }
}

function checkedChanges(
  definitions: CustomFieldDefinition[],
  current: unknown,
  changes: CustomFieldChanges,
  target: CustomFieldScope,
): CustomFieldValues {
  const problems = customFieldProblems(definitions, changes, target);
  if (problems.length > 0) throw new BadRequestException(problems.join('; '));
  return applyCustomFieldChanges(current, changes);
}
