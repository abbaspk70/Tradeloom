import { Injectable } from '@nestjs/common';
import {
  BaseProviderAdapter,
  CredentialSchema,
  FieldDefinition,
  ProviderMetadata,
  TargetTypeDefinition,
  TransformerDefinition,
  TransformResult,
} from './base.adapter';
import { ShopifyAdapter } from './shopify/shopify.adapter';
import { WooCommerceAdapter } from './woocommerce/woocommerce.adapter';
import {
  ShopifyApiService,
  ShopifyCredentials,
} from './shopify/shopify-api.service';
import { SyncResourceService } from '../sync-resources/sync-resource.service';
import { CollectionRuleResolverService } from '../collection-rules/collection-rule-resolver.service';

/**
 * Provider Registry Service
 *
 * Central registry for all provider adapters.
 * Provides methods to get provider metadata, target types, and fields.
 */
@Injectable()
export class ProviderRegistry {
  private readonly adapters: Map<string, BaseProviderAdapter> = new Map();

  constructor(
    private readonly shopifyApiService: ShopifyApiService,
    private readonly syncResourceService: SyncResourceService,
    private readonly collectionRuleResolver: CollectionRuleResolverService,
  ) {
    // Register all providers with their dependencies
    this.registerAdapter(
      new ShopifyAdapter(
        this.shopifyApiService,
        this.syncResourceService,
        this.collectionRuleResolver,
      ),
    );
    this.registerAdapter(new WooCommerceAdapter());
  }

  private registerAdapter(adapter: BaseProviderAdapter): void {
    this.adapters.set(adapter.providerKey, adapter);
  }

  /**
   * Get all registered providers
   */
  getAllProviders(): ProviderMetadata[] {
    return Array.from(this.adapters.values()).map(
      (adapter) => adapter.metadata,
    );
  }

  /**
   * Get a specific provider adapter
   */
  getAdapter(providerKey: string): BaseProviderAdapter | undefined {
    return this.adapters.get(providerKey);
  }

  /**
   * Check if a provider is registered
   */
  hasProvider(providerKey: string): boolean {
    return this.adapters.has(providerKey);
  }

  /**
   * Get target types for a provider
   */
  getTargetTypes(providerKey: string): TargetTypeDefinition[] {
    const adapter = this.adapters.get(providerKey);
    return adapter ? adapter.getTargetTypes() : [];
  }

  /**
   * Get fields for a specific provider and target type
   */
  getFieldsForTargetType(
    providerKey: string,
    targetType: string,
  ): FieldDefinition[] {
    const adapter = this.adapters.get(providerKey);
    return adapter ? adapter.getFieldsForTargetType(targetType) : [];
  }

  /**
   * Get transformers for a provider
   */
  getTransformers(providerKey: string): TransformerDefinition[] {
    const adapter = this.adapters.get(providerKey);
    return adapter ? adapter.getTransformers() : [];
  }

  /**
   * Get credential schema for a provider
   */
  getCredentialSchema(providerKey: string): CredentialSchema | null {
    const adapter = this.adapters.get(providerKey);
    return adapter ? adapter.getCredentialSchema() : null;
  }

  /**
   * Transform a record using a provider's adapter (synchronous)
   */
  transformRecord(
    providerKey: string,
    sourceData: Record<string, unknown>,
    fieldMappings: Array<{
      internalField: string;
      externalField: string;
      transformer: string;
      config?: Record<string, unknown>;
      enabled: boolean;
    }>,
  ): { data: Record<string, unknown>; errors: string[] } {
    const adapter = this.adapters.get(providerKey);
    if (!adapter) {
      return { data: {}, errors: [`Provider "${providerKey}" not found`] };
    }
    return adapter.transformRecord(sourceData, fieldMappings);
  }

  /**
   * Each enabled mapping's value as a sync would send it, field by field, writing
   * nothing: references are looked up, an image not uploaded yet keeps its URL.
   */
  async previewRecord(
    providerKey: string,
    sourceData: Record<string, unknown>,
    fieldMappings: Array<{
      internalField: string;
      externalField: string;
      transformer: string;
      config?: Record<string, unknown>;
      enabled: boolean;
    }>,
    tenantId: string,
  ): Promise<TransformResult[]> {
    const adapter = this.adapters.get(providerKey);
    if (!adapter) throw new Error(`Provider "${providerKey}" not found`);
    const results: TransformResult[] = [];
    for (const fieldMapping of fieldMappings.filter((fm) => fm.enabled)) {
      const context = { sourceData, fieldMapping };
      results.push(
        adapter instanceof ShopifyAdapter
          ? await adapter.transformFieldAsync(context, tenantId, null)
          : adapter.transformField(context),
      );
    }
    return results;
  }

  /**
   * Transform a record using a provider's adapter (async - supports image upload and other async operations)
   */
  async transformRecordAsync(
    providerKey: string,
    sourceData: Record<string, unknown>,
    fieldMappings: Array<{
      internalField: string;
      externalField: string;
      transformer: string;
      config?: Record<string, unknown>;
      enabled: boolean;
    }>,
    tenantId: string,
    credentials: ShopifyCredentials,
  ): Promise<{ data: Record<string, unknown>; errors: string[] }> {
    const adapter = this.adapters.get(providerKey);
    if (!adapter) {
      return { data: {}, errors: [`Provider "${providerKey}" not found`] };
    }

    // Check if adapter supports async transformations (currently only ShopifyAdapter)
    if (adapter instanceof ShopifyAdapter) {
      return adapter.transformRecordAsync(
        sourceData,
        fieldMappings,
        tenantId,
        credentials,
      );
    }

    // Fall back to synchronous transformation for adapters that don't support async
    return adapter.transformRecord(sourceData, fieldMappings);
  }
}
