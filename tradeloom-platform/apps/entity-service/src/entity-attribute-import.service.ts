import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@app/shared';
import type {
  AttributeImportResult,
  ImportEntityAttributesDto,
} from '@app/shared';
import { AttributeDataType, Prisma } from '@prisma/client';
import { planAttributeImport } from './attribute-import';
import type { AttributeImportPlan } from './attribute-import';

// Thousands of values in one go: longer than Prisma's 5 s default
const IMPORT_TRANSACTION_TIMEOUT_MS = 30_000;

/**
 * The attribute CSV import (Entity Attributes → Import CSV): adds the attributes and
 * values the tenant lacks, all or nothing. Nothing existing changes and no entity is
 * linked, so no entity's sync data changes and nothing is published.
 */
@Injectable()
export class EntityAttributeImportService {
  private readonly logger = new Logger(EntityAttributeImportService.name);

  constructor(private readonly prisma: PrismaService) {}

  async import(
    tenantId: string,
    dto: ImportEntityAttributesDto,
  ): Promise<AttributeImportResult> {
    const keys = [...new Set(dto.rows.map((row) => row.key))];
    const existing = await this.prisma.entityAttribute.findMany({
      where: { tenantId, key: { in: keys } },
      select: {
        key: true,
        name: true,
        values: { select: { value: true, label: true } },
      },
    });
    const plan = planAttributeImport(dto.rows, existing);
    const createdAttributes = plan.items.filter((item) => item.isNew).length;
    const createdValues = plan.items.reduce(
      (sum, item) => sum + item.newValues.length,
      0,
    );
    const applied = !dto.dryRun && plan.errors.length === 0;
    if (applied) {
      await this.prisma.$transaction((tx) => this.write(tx, tenantId, plan), {
        timeout: IMPORT_TRANSACTION_TIMEOUT_MS,
      });
      this.logger.log({
        event: 'attribute_import',
        tenantId,
        createdAttributes,
        createdValues,
      });
    }
    return {
      attributes: plan.items,
      createdAttributes,
      createdValues,
      errors: plan.errors,
      applied,
    };
  }

  // New attributes, then new values; each list above what is there, in the file's
  // order (lists show position descending, like a single create puts it on top)
  private async write(
    tx: Prisma.TransactionClient,
    tenantId: string,
    plan: AttributeImportPlan,
  ): Promise<void> {
    const newAttributes = plan.items.filter((item) => item.isNew);
    if (newAttributes.length > 0) {
      const top = await tx.entityAttribute.aggregate({
        where: { tenantId },
        _max: { position: true },
      });
      const base = top._max.position ?? -1;
      await tx.entityAttribute.createMany({
        data: newAttributes.map((item, index) => {
          const settings = plan.settings.get(item.key);
          return {
            tenantId,
            key: item.key,
            name: item.name,
            dataType: settings?.dataType ?? AttributeDataType.STRING,
            unit: settings?.unit || null,
            isFilterable: settings?.isFilterable ?? true,
            singleValue: settings?.singleValue ?? false,
            position: base + newAttributes.length - index,
          };
        }),
      });
    }

    const withValues = plan.items.filter((item) => item.newValues.length > 0);
    if (withValues.length === 0) return;
    const attributes = await tx.entityAttribute.findMany({
      where: { tenantId, key: { in: withValues.map((item) => item.key) } },
      select: { id: true, key: true },
    });
    const idByKey = new Map(attributes.map((a) => [a.key, a.id]));
    const tops = await tx.attributeValue.groupBy({
      by: ['attributeId'],
      where: { tenantId, attributeId: { in: attributes.map((a) => a.id) } },
      _max: { position: true },
    });
    const topById = new Map(tops.map((t) => [t.attributeId, t._max.position]));
    await tx.attributeValue.createMany({
      data: withValues.flatMap((item) => {
        const attributeId = idByKey.get(item.key);
        if (!attributeId) {
          throw new Error(`Attribute ${item.key} missing after its create`);
        }
        const base = topById.get(attributeId) ?? -1;
        return item.newValues.map((value, index) => ({
          tenantId,
          attributeId,
          value: value.value,
          label: value.label,
          position: base + item.newValues.length - index,
        }));
      }),
    });
  }
}
