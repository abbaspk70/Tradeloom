import { Injectable, Logger } from '@nestjs/common';
import { getErrorMessage, PrismaService } from '@app/shared';
import type { ThemeTemplates } from '@app/shared';
import { ShopifyApiService } from '../providers/shopify/shopify-api.service';
import { ActiveShopifyConnection } from './active-shopify-connection';
import { themeTemplates } from './theme-templates';

// Shopify's answer when the app lacks a scope ("Access denied for themes field...")
const ACCESS_DENIED = /access denied/i;

/**
 * The templates of the shop's published theme, for the sync target config form:
 * which suffixes exist for each metaobject type and for collections. Reads only.
 */
@Injectable()
export class ThemeTemplatesService {
  private readonly logger = new Logger(ThemeTemplatesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly shopifyApi: ShopifyApiService,
    private readonly shopifyConnection: ActiveShopifyConnection,
  ) {}

  async list(tenantId: string, connectionId: string): Promise<ThemeTemplates> {
    const credentials = await this.shopifyConnection.forConnection(
      tenantId,
      connectionId,
    );
    const mappingSets = await this.prisma.mappingSet.findMany({
      where: {
        tenantId,
        provider: 'shopify',
        targetType: 'metaobject',
        targetSubtype: { not: null },
      },
      select: { resourceType: true, targetSubtype: true },
      orderBy: [{ resourceType: 'asc' }, { targetSubtype: 'asc' }],
    });
    const metaobjectTypes = mappingSets.map((set) => ({
      resourceType: set.resourceType,
      metaobjectType: set.targetSubtype ?? '',
    }));

    try {
      const theme = await this.shopifyApi.publishedThemeTemplates(credentials);
      return {
        themeName: theme?.themeName ?? null,
        templates: theme ? themeTemplates(theme.filenames) : [],
        metaobjectTypes,
        unavailableReason: theme ? null : 'The shop has no published theme',
      };
    } catch (error) {
      // The form still takes a typed suffix; say why there is no list
      const message = getErrorMessage(error);
      this.logger.warn({ event: 'theme_templates_unavailable', tenantId });
      return {
        themeName: null,
        templates: [],
        metaobjectTypes,
        unavailableReason: ACCESS_DENIED.test(message)
          ? 'The Shopify app has no read_themes permission'
          : `The theme could not be read: ${message}`,
      };
    }
  }
}
