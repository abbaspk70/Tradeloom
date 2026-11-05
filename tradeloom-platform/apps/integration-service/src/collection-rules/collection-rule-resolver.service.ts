import { Injectable, Logger } from '@nestjs/common';
import { toText, PrismaService } from '@app/shared';
import type { Provider } from '@app/shared';

export interface CollectionRuleTemplateValue {
  source: string; // 'domain' | 'static'
  resource: string; // 'entity' | 'node' | 'service'
  field: string; // field path like 'slug', 'name', 'parent.slug'
  template?: string; // template pattern like 'device:{value}'
}

export interface CollectionRuleTemplate {
  // Stored as lowercase snake_case; normalized to Shopify GraphQL enum on output.
  // Valid Shopify CollectionRuleColumn values (after normalization):
  //   TAG, TITLE, TYPE, VENDOR,
  //   PRODUCT_TAXONOMY_NODE_ID, PRODUCT_CATEGORY_ID, PRODUCT_CATEGORY_ID_WITH_DESCENDANTS,
  //   PRODUCT_METAFIELD_DEFINITION,
  //   IS_PRICE_REDUCED,
  //   VARIANT_TITLE, VARIANT_PRICE, VARIANT_COMPARE_AT_PRICE,
  //   VARIANT_WEIGHT, VARIANT_INVENTORY, VARIANT_METAFIELD_DEFINITION
  // Note: store as 'product_type' or 'type' — both are mapped to TYPE for Shopify.
  column: string;
  // Valid Shopify CollectionRuleRelation values (stored lowercase, uppercased on output):
  //   equals, not_equals, contains, not_contains, starts_with, ends_with,
  //   greater_than, less_than, is_set, is_not_set
  relation: string;
  value: CollectionRuleTemplateValue;
}

export interface ResolvedCollectionRule {
  column: string;
  relation: string;
  condition: string;
}

export interface CollectionRuleSet {
  appliedDisjunctively: boolean; // false = ALL, true = ANY
  rules: ResolvedCollectionRule[];
}

/**
 * Maps uppercased internal/legacy column names to the correct Shopify GraphQL
 * CollectionRuleColumn enum values where they differ.
 * Source: https://shopify.dev/docs/api/admin-graphql/2024-01/enums/CollectionRuleColumn
 */
const SHOPIFY_COLUMN_MAP: Record<string, string> = {
  // 'product_type' is a common legacy name; Shopify's enum value is TYPE
  PRODUCT_TYPE: 'TYPE',
};

/**
 * Valid CollectionRuleRelation values per column, per Shopify docs (2024-01).
 * Source: https://shopify.dev/docs/api/admin-rest/2024-01/resources/smartcollection
 *
 * Rules that use an invalid column/relation combination are dropped with a warning
 * before being sent to Shopify (they would fail there anyway).
 */
const COLUMN_VALID_RELATIONS: Record<string, readonly string[]> = {
  // Text columns
  TITLE: [
    'EQUALS',
    'NOT_EQUALS',
    'STARTS_WITH',
    'ENDS_WITH',
    'CONTAINS',
    'NOT_CONTAINS',
  ],
  TYPE: [
    'EQUALS',
    'NOT_EQUALS',
    'STARTS_WITH',
    'ENDS_WITH',
    'CONTAINS',
    'NOT_CONTAINS',
  ],
  VENDOR: [
    'EQUALS',
    'NOT_EQUALS',
    'STARTS_WITH',
    'ENDS_WITH',
    'CONTAINS',
    'NOT_CONTAINS',
  ],
  VARIANT_TITLE: [
    'EQUALS',
    'NOT_EQUALS',
    'STARTS_WITH',
    'ENDS_WITH',
    'CONTAINS',
    'NOT_CONTAINS',
  ],

  // Numeric columns (NOT_EQUALS excluded for VARIANT_INVENTORY)
  VARIANT_PRICE: ['EQUALS', 'NOT_EQUALS', 'GREATER_THAN', 'LESS_THAN'],
  VARIANT_COMPARE_AT_PRICE: [
    'EQUALS',
    'NOT_EQUALS',
    'GREATER_THAN',
    'LESS_THAN',
  ],
  VARIANT_WEIGHT: ['EQUALS', 'NOT_EQUALS', 'GREATER_THAN', 'LESS_THAN'],
  VARIANT_INVENTORY: ['EQUALS', 'GREATER_THAN', 'LESS_THAN'],

  // Tag — equals only
  TAG: ['EQUALS'],

  // Boolean — is_set / is_not_set only
  IS_PRICE_REDUCED: ['IS_SET', 'IS_NOT_SET'],

  // Category / taxonomy — equals only
  PRODUCT_CATEGORY_ID: ['EQUALS'],
  PRODUCT_CATEGORY_ID_WITH_DESCENDANTS: ['EQUALS'],
  PRODUCT_TAXONOMY_NODE_ID: ['EQUALS'],

  // Metafield definitions — type-dependent at runtime, but these are the possible values
  PRODUCT_METAFIELD_DEFINITION: ['EQUALS', 'GREATER_THAN', 'LESS_THAN'],
  VARIANT_METAFIELD_DEFINITION: ['EQUALS', 'GREATER_THAN', 'LESS_THAN'],
};

@Injectable()
export class CollectionRuleResolverService {
  private readonly logger = new Logger(CollectionRuleResolverService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Get resolved collection rules for a sync resource
   * 1. Check for override rules first
   * 2. If no override, resolve template rules
   */
  async getResolvedRules(
    tenantId: string,
    provider: Provider,
    syncResourceId: string,
    resourceType: string,
    resourceTypeKey: string,
    sourceData: Record<string, unknown>,
  ): Promise<CollectionRuleSet | null> {
    // 1. Check for override rules first
    const override = await this.prisma.collectionRuleOverride.findUnique({
      where: {
        tenantId_provider_syncResourceId: {
          tenantId,
          provider,
          syncResourceId,
        },
      },
    });

    if (override && override.isActive) {
      this.logger.debug(
        `Found active override for sync resource ${syncResourceId}`,
      );
      // Rules are stored as an array directly
      const rules = override.rules as unknown as ResolvedCollectionRule[];

      // Get match policy from override or fall back to template
      let matchPolicy = override.matchPolicy;
      if (!matchPolicy) {
        const template = await this.getTemplate(
          tenantId,
          provider,
          resourceType,
          resourceTypeKey,
        );
        matchPolicy = template?.matchPolicy || 'all';
      }

      // Normalize to uppercase for Shopify GraphQL API, then apply Shopify-specific mappings
      const normalizedRules = (rules || [])
        .map((r) => {
          const col = r.column.toUpperCase();
          return {
            column: SHOPIFY_COLUMN_MAP[col] ?? col,
            relation: r.relation.toUpperCase(),
            condition: r.condition,
          };
        })
        .filter((r) => this.isValidColumnRelation(r.column, r.relation));

      return {
        appliedDisjunctively: matchPolicy === 'any',
        rules: normalizedRules,
      };
    }

    // 2. Get template and resolve rules
    const template = await this.getTemplate(
      tenantId,
      provider,
      resourceType,
      resourceTypeKey,
    );
    if (!template || !template.isActive) {
      this.logger.debug(
        `No active template for ${resourceType}/${resourceTypeKey}`,
      );
      return null;
    }

    // Rules are stored as an array directly
    const templateRules = template.rules as unknown as CollectionRuleTemplate[];
    if (!templateRules || templateRules.length === 0) {
      return null;
    }

    const resolvedRules = this.resolveTemplateRules(templateRules, sourceData);

    return {
      appliedDisjunctively: template.matchPolicy === 'any',
      rules: resolvedRules,
    };
  }

  /** Whether resources of this type get collections: an active template with rules. */
  async hasActiveTemplate(
    tenantId: string,
    provider: Provider,
    resourceType: string,
    resourceTypeKey: string,
  ): Promise<boolean> {
    const template = await this.getTemplate(
      tenantId,
      provider,
      resourceType,
      resourceTypeKey,
    );
    return (
      !!template?.isActive &&
      Array.isArray(template.rules) &&
      template.rules.length > 0
    );
  }

  /**
   * Whether a node gets a collection: its type has an active template with rules.
   * A page of another type (service and navigation pages on phoneneed.se) never
   * does, so a reference to its collection is not pending, just empty.
   */
  async nodeGetsCollection(
    tenantId: string,
    provider: Provider,
    nodeId: string,
  ): Promise<boolean> {
    const node = await this.prisma.node.findFirst({
      where: { id: nodeId, tenantId },
      select: { nodeType: { select: { key: true } } },
    });
    return (
      !!node?.nodeType &&
      this.hasActiveTemplate(tenantId, provider, 'node', node.nodeType.key)
    );
  }

  private async getTemplate(
    tenantId: string,
    provider: Provider,
    resourceType: string,
    resourceTypeKey: string,
  ) {
    return this.prisma.collectionRuleSetTemplate.findUnique({
      where: {
        tenantId_provider_resourceType_resourceTypeKey: {
          tenantId,
          provider,
          resourceType,
          resourceTypeKey,
        },
      },
    });
  }

  /**
   * Resolve template rules into actual rules using source data
   * Converts column and relation to uppercase for Shopify GraphQL API
   */
  private resolveTemplateRules(
    templateRules: CollectionRuleTemplate[],
    sourceData: Record<string, unknown>,
  ): ResolvedCollectionRule[] {
    return templateRules
      .map((rule) => {
        const value = this.resolveValue(rule.value, sourceData);
        const col = rule.column.toUpperCase();
        return {
          // Shopify expects uppercase enum values (TAG, TITLE, TYPE, etc.)
          column: SHOPIFY_COLUMN_MAP[col] ?? col,
          relation: rule.relation.toUpperCase(),
          condition: value,
        };
      })
      .filter((rule) => rule.condition !== null && rule.condition !== '')
      .filter((rule) => this.isValidColumnRelation(rule.column, rule.relation));
  }

  /**
   * Resolve a template value using source data
   */
  private resolveValue(
    templateValue: CollectionRuleTemplateValue,
    sourceData: Record<string, unknown>,
  ): string {
    if (templateValue.source === 'static') {
      return templateValue.template || '';
    }

    // Get the field value from source data
    const fieldValue = this.getNestedValue(sourceData, templateValue.field);
    if (fieldValue === null || fieldValue === undefined) {
      return '';
    }

    const stringValue = toText(fieldValue);

    // Apply template if provided
    if (templateValue.template) {
      return templateValue.template.replace('{value}', stringValue);
    }

    return stringValue;
  }

  /**
   * Returns false (and logs a warning) if the relation is not valid for the given column.
   * Unknown columns are allowed through so future Shopify additions don't silently break.
   */
  private isValidColumnRelation(column: string, relation: string): boolean {
    const validRelations = COLUMN_VALID_RELATIONS[column];
    if (!validRelations) return true; // unknown column — let Shopify decide
    if (validRelations.includes(relation)) return true;
    this.logger.warn(
      `Dropping invalid rule: column=${column} does not support relation=${relation}. ` +
        `Valid relations: ${validRelations.join(', ')}`,
    );
    return false;
  }

  /**
   * Get nested value from object using dot notation
   */
  private getNestedValue(obj: Record<string, unknown>, path: string): unknown {
    return path.split('.').reduce((current, key) => {
      if (current === null || current === undefined) return null;
      return (current as Record<string, unknown>)[key];
    }, obj as unknown);
  }
}
