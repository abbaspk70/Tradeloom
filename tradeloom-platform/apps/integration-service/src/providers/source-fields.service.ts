import { Injectable } from '@nestjs/common';
import { PrismaService } from '@app/shared';
import type { SyncableResourceType } from '@app/shared';
import {
  attributeSourceFields,
  customFieldSourceFields,
  getSourceFields,
  type SourceFieldDefinition,
} from './source-fields.constants';

/**
 * The source fields the mapping picker offers a tenant: the fixed fields of a
 * resource type, one per attribute and (on services) one per custom field.
 */
@Injectable()
export class SourceFieldsService {
  constructor(private readonly prisma: PrismaService) {}

  async forTenant(
    tenantId: string,
    resourceType: SyncableResourceType,
  ): Promise<SourceFieldDefinition[]> {
    const order = [{ position: 'desc' as const }, { id: 'asc' as const }];
    const [attributes, customFields] = await Promise.all([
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
    ]);
    return [
      ...getSourceFields(resourceType),
      ...customFieldSourceFields(resourceType, customFields),
      ...attributeSourceFields(resourceType, attributes),
    ];
  }
}
