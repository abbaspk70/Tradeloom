import { Injectable } from '@nestjs/common';
import { PrismaService } from '@app/shared';
import type { SyncableResourceType } from '@app/shared';
import {
  attributeSourceFields,
  customFieldSourceFields,
  entityPageSourceFields,
  getSourceFields,
  type SourceFieldDefinition,
} from './source-fields.constants';

/**
 * The source fields the mapping picker offers a tenant: the fixed fields of a
 * resource type, one per attribute, (on services) one per custom field and (on
 * nodes and services) one per node type for the entity's pages.
 */
@Injectable()
export class SourceFieldsService {
  constructor(private readonly prisma: PrismaService) {}

  async forTenant(
    tenantId: string,
    resourceType: SyncableResourceType,
  ): Promise<SourceFieldDefinition[]> {
    const order = [{ position: 'desc' as const }, { id: 'asc' as const }];
    const [attributes, customFields, nodeTypes] = await Promise.all([
      this.prisma.entityAttribute.findMany({
        where: { tenantId },
        select: { key: true, name: true },
        orderBy: order,
      }),
      this.prisma.customField.findMany({
        where: { tenantId },
        select: { key: true, label: true, type: true },
        orderBy: order,
      }),
      this.prisma.nodeType.findMany({
        where: { tenantId },
        select: { key: true, label: true },
        orderBy: order,
      }),
    ]);
    return [
      ...getSourceFields(resourceType),
      ...customFieldSourceFields(resourceType, customFields),
      ...attributeSourceFields(resourceType, attributes),
      ...entityPageSourceFields(resourceType, nodeTypes),
    ];
  }
}
