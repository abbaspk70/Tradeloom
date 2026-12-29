import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService, apiError } from '@app/shared';
import type { FieldDefinition } from './base.adapter';
import { ProviderRegistry } from './provider.registry';
import {
  ShopifyApiService,
  ShopifyCredentials,
} from './shopify/shopify-api.service';
import type { ShopifyTargetField } from './shopify/shopify-definitions.api';
import {
  onlyResourceType,
  shopifyFieldAssist,
} from './shopify/shopify-field-assist';
import { SHOPIFY_PROVIDER_KEY } from './shopify/shopify.constants';
import { ConnectionCredentialsService } from './connection-credentials.service';

/**
 * The fields a mapping set can write in a connected store: the target type's fixed
 * fields plus the store's own (metaobject fields, metafields), each with the
 * transformers that fit its type and the suggestion a new mapping row gets.
 */
@Injectable()
export class TargetFieldsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly providerRegistry: ProviderRegistry,
    private readonly shopifyApiService: ShopifyApiService,
    private readonly connectionCredentials: ConnectionCredentialsService,
  ) {}

  async forSubtype(
    tenantId: string,
    connectionId: string,
    targetType: string,
    subtype: string,
  ): Promise<FieldDefinition[]> {
    const connection = await this.prisma.externalConnection.findFirst({
      where: { id: connectionId, tenantId },
    });
    if (!connection)
      throw new NotFoundException(apiError('connectionNotFound'));

    const baseFields = this.providerRegistry.getFieldsForTargetType(
      connection.provider,
      targetType,
    );
    if (connection.provider !== SHOPIFY_PROVIDER_KEY) return baseFields;

    const credentials =
      this.connectionCredentials.forStore<ShopifyCredentials>(connection);
    const storeFields = await this.shopifyFields(
      credentials,
      targetType,
      subtype,
    );
    if (!storeFields) return baseFields;
    return [
      ...baseFields,
      ...(await this.withAssist(tenantId, credentials, storeFields)),
    ];
  }

  private shopifyFields(
    credentials: ShopifyCredentials,
    targetType: string,
    subtype: string,
  ): Promise<ShopifyTargetField[]> | null {
    if (targetType === 'metaobject')
      return this.shopifyApiService.getMetaobjectFieldDefinitions(
        credentials,
        subtype,
      );
    if (targetType === 'collection')
      return this.shopifyApiService.getMetafieldDefinitions(
        credentials,
        'COLLECTION',
      );
    if (targetType === 'product')
      return this.shopifyApiService.getMetafieldDefinitions(
        credentials,
        'PRODUCT',
      );
    return null;
  }

  /** Adds each field's fitting transformers and suggestion; reference targets come from the tenant's mapping sets. */
  private async withAssist(
    tenantId: string,
    credentials: ShopifyCredentials,
    fields: ShopifyTargetField[],
  ): Promise<FieldDefinition[]> {
    const sets = await this.prisma.mappingSet.findMany({
      where: { tenantId, provider: SHOPIFY_PROVIDER_KEY, isActive: true },
      select: { resourceType: true, targetType: true, targetSubtype: true },
    });
    // Definition ids are looked up only when a field references a metaobject definition
    const definitionTypes = fields.some((field) => field.referencedDefinitionId)
      ? await this.shopifyApiService.getMetaobjectDefinitionTypes(credentials)
      : new Map<string, string>();
    const product = onlyResourceType(
      sets.filter((set) => set.targetType === 'product'),
    );

    return fields.map(({ referencedDefinitionId, ...field }) => {
      const definitionType = referencedDefinitionId
        ? definitionTypes.get(referencedDefinitionId)
        : undefined;
      const metaobject = definitionType
        ? onlyResourceType(
            sets.filter(
              (set) =>
                set.targetType === 'metaobject' &&
                set.targetSubtype === definitionType,
            ),
          )
        : null;
      return {
        ...field,
        ...shopifyFieldAssist(field.providerType, { metaobject, product }),
      };
    });
  }
}
