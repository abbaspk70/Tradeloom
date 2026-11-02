import { Injectable } from '@nestjs/common';
import { PrismaService } from '@app/shared';
import type { SyncableResourceType } from '@app/shared';
import {
  attributeSourceFields,
  getSourceFields,
  type SourceFieldDefinition,
} from './source-fields.constants';

/**
 * The source fields the mapping picker offers a tenant: the fixed fields of a
 * resource type and one per attribute the tenant defined.
 */
@Injectable()
export class SourceFieldsService {
  constructor(private readonly prisma: PrismaService) {}

  async forTenant(
    tenantId: string,
    resourceType: SyncableResourceType,
  ): Promise<SourceFieldDefinition[]> {
    const attributes = await this.prisma.entityAttribute.findMany({
      where: { tenantId },
      select: { key: true, name: true },
      orderBy: [{ position: 'desc' }, { id: 'asc' }],
    });
    return [
      ...getSourceFields(resourceType),
      ...attributeSourceFields(resourceType, attributes),
    ];
  }
}
