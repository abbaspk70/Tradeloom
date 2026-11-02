import { Controller, NotFoundException } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS, PrismaService } from '@app/shared';
import { ProviderRegistry } from './provider.registry';
import {
  ShopifyApiService,
  ShopifyCredentials,
} from './shopify/shopify-api.service';
import { RESOURCE_TYPES } from './source-fields.constants';
import { SourceFieldsService } from './source-fields.service';
import { SHOPIFY_PROVIDER_KEY } from './shopify/shopify.constants';
import { ConnectionCredentialsService } from './connection-credentials.service';
import type { MessagePayload } from '@app/shared';

@Controller()
export class ProviderMetadataController {
  constructor(
    private readonly connectionCredentials: ConnectionCredentialsService,
    private readonly providerRegistry: ProviderRegistry,
    private readonly shopifyApiService: ShopifyApiService,
    private readonly prisma: PrismaService,
    private readonly sourceFields: SourceFieldsService,
  ) {}

  @MessagePattern(MESSAGE_PATTERNS.PROVIDER_GET_ALL)
  getAllProviders() {
    return this.providerRegistry.getAllProviders();
  }

  @MessagePattern(MESSAGE_PATTERNS.PROVIDER_GET_TARGET_TYPES)
  getTargetTypes(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.PROVIDER_GET_TARGET_TYPES>,
  ) {
    return this.providerRegistry.getTargetTypes(data.provider);
  }

  @MessagePattern(MESSAGE_PATTERNS.PROVIDER_GET_TARGET_FIELDS)
  getTargetFields(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.PROVIDER_GET_TARGET_FIELDS>,
  ) {
    return this.providerRegistry.getFieldsForTargetType(
      data.provider,
      data.targetType,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.PROVIDER_GET_TRANSFORMERS)
  getTransformers(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.PROVIDER_GET_TRANSFORMERS>,
  ) {
    return this.providerRegistry.getTransformers(data.provider);
  }

  @MessagePattern(MESSAGE_PATTERNS.PROVIDER_GET_CREDENTIAL_SCHEMA)
  getCredentialSchema(
    @Payload()
    data: MessagePayload<
      typeof MESSAGE_PATTERNS.PROVIDER_GET_CREDENTIAL_SCHEMA
    >,
  ) {
    return this.providerRegistry.getCredentialSchema(data.provider);
  }

  /**
   * Get dynamic subtypes for a target type (e.g., metaobject types from Shopify)
   * Requires connectionId to access credentials for API calls
   */
  @MessagePattern(MESSAGE_PATTERNS.PROVIDER_GET_TARGET_SUBTYPES)
  async getTargetSubtypes(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.PROVIDER_GET_TARGET_SUBTYPES>,
  ) {
    const connection = await this.prisma.externalConnection.findUnique({
      where: { id: data.connectionId },
    });

    if (!connection) {
      throw new NotFoundException('External connection not found');
    }

    if (connection.tenantId !== data.tenantId) {
      throw new NotFoundException('External connection not found');
    }

    // Currently only Shopify metaobjects support dynamic subtypes
    if (
      connection.provider === SHOPIFY_PROVIDER_KEY &&
      data.targetType === 'metaobject'
    ) {
      const credentials =
        this.connectionCredentials.read<ShopifyCredentials>(connection);
      return this.shopifyApiService.getMetaobjectDefinitions(credentials);
    }

    return [];
  }

  /**
   * Get fields for a dynamic subtype (e.g., fields for a specific metaobject type)
   * Requires connectionId to access credentials for API calls
   */
  @MessagePattern(MESSAGE_PATTERNS.PROVIDER_GET_TARGET_SUBTYPE_FIELDS)
  async getTargetSubtypeFields(
    @Payload()
    data: MessagePayload<
      typeof MESSAGE_PATTERNS.PROVIDER_GET_TARGET_SUBTYPE_FIELDS
    >,
  ) {
    const connection = await this.prisma.externalConnection.findUnique({
      where: { id: data.connectionId },
    });

    if (!connection) {
      throw new NotFoundException('External connection not found');
    }

    if (connection.tenantId !== data.tenantId) {
      throw new NotFoundException('External connection not found');
    }

    const credentials =
      this.connectionCredentials.read<ShopifyCredentials>(connection);

    // Handle Shopify metaobjects (dynamic fields from metaobject definition)
    if (
      connection.provider === SHOPIFY_PROVIDER_KEY &&
      data.targetType === 'metaobject'
    ) {
      // Get base fields from the static definition
      const baseFields = this.providerRegistry.getFieldsForTargetType(
        connection.provider,
        data.targetType,
      );

      // Get dynamic fields from Shopify metaobject definition
      const dynamicFields =
        await this.shopifyApiService.getMetaobjectFieldDefinitions(
          credentials,
          data.subtype,
        );

      return [...baseFields, ...dynamicFields];
    }

    // Handle Shopify collections (dynamic metafield definitions)
    if (
      connection.provider === SHOPIFY_PROVIDER_KEY &&
      data.targetType === 'collection'
    ) {
      // Get base fields from the static definition
      const baseFields = this.providerRegistry.getFieldsForTargetType(
        connection.provider,
        data.targetType,
      );

      // Get dynamic metafield definitions from Shopify
      const metafieldDefinitions =
        await this.shopifyApiService.getMetafieldDefinitions(
          credentials,
          'COLLECTION',
        );

      return [...baseFields, ...metafieldDefinitions];
    }

    // Handle Shopify products (dynamic metafield definitions)
    if (
      connection.provider === SHOPIFY_PROVIDER_KEY &&
      data.targetType === 'product'
    ) {
      // Get base fields from the static definition
      const baseFields = this.providerRegistry.getFieldsForTargetType(
        connection.provider,
        data.targetType,
      );

      // Get dynamic metafield definitions from Shopify
      const metafieldDefinitions =
        await this.shopifyApiService.getMetafieldDefinitions(
          credentials,
          'PRODUCT',
        );

      return [...baseFields, ...metafieldDefinitions];
    }

    // Fall back to static fields
    return this.providerRegistry.getFieldsForTargetType(
      connection.provider,
      data.targetType,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.RESOURCE_TYPE_GET_ALL)
  getAllResourceTypes() {
    return RESOURCE_TYPES.map((rt) => ({
      key: rt.key,
      label: rt.label,
      description: rt.description,
    }));
  }

  @MessagePattern(MESSAGE_PATTERNS.RESOURCE_TYPE_GET_FIELDS)
  getSourceFields(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.RESOURCE_TYPE_GET_FIELDS>,
  ) {
    return this.sourceFields.forTenant(data.tenantId, data.resourceType);
  }
}
