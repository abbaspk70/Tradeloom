import { Injectable } from '@nestjs/common';
import { ShopifyGraphqlClient } from './shopify-graphql.client';
import { ShopifyDefinitionsApi } from './shopify-definitions.api';
import { ShopifyMetaobjectsApi } from './shopify-metaobjects.api';
import { ShopifyCollectionsApi } from './shopify-collections.api';
import { ShopifyProductsApi } from './shopify-products.api';
import { ShopifyFilesApi } from './shopify-files.api';
import { ShopifyPublicationsApi } from './shopify-publications.api';
import { ShopifyMenusApi } from './shopify-menus.api';
import { ShopifyRedirectsApi } from './shopify-redirects.api';
import { ShopifyTemplatesApi } from './shopify-templates.api';
import { ShopifyThemesApi } from './shopify-themes.api';

export type { ShopifyCredentials } from './shopify-graphql.client';
export type {
  MetaobjectDefinition,
  MetaobjectDefinitionField,
} from './shopify-definitions.api';
export { toMetaobjectFields } from './shopify-metaobjects.api';
export type { CollectionInput } from './shopify-collections.api';
export type { StoreTemplate } from './shopify-templates.api';
export type { PublishedThemeTemplates } from './shopify-themes.api';
export type {
  ShopifyMenuItemInput,
  ShopifyMenuResult,
} from './shopify-menus.api';

/**
 * ShopifyApiService
 *
 * The Shopify Admin API as one injectable service. The work is done by a GraphQL
 * client (transport: domain check, rate limit, timeout, retries, paging) and one
 * class per area; this facade only exposes their methods, so callers depend on a
 * single service.
 */
@Injectable()
export class ShopifyApiService {
  private readonly client = new ShopifyGraphqlClient();
  private readonly definitions = new ShopifyDefinitionsApi(this.client);
  private readonly metaobjects = new ShopifyMetaobjectsApi(this.client);
  private readonly collections = new ShopifyCollectionsApi(this.client);
  private readonly products = new ShopifyProductsApi(this.client);
  private readonly files = new ShopifyFilesApi(this.client);
  private readonly publications = new ShopifyPublicationsApi(this.client);
  private readonly menus = new ShopifyMenusApi(this.client);
  private readonly redirects = new ShopifyRedirectsApi(this.client);
  private readonly templates = new ShopifyTemplatesApi(this.client);
  private readonly themes = new ShopifyThemesApi(this.client);

  // Explicitly typed delegates: bind() would type them as any here
  // (strictBindCallApply is off), and callers would lose every type
  graphql<T>(...args: Parameters<ShopifyGraphqlClient['graphql']>): Promise<T> {
    return this.client.graphql<T>(...args);
  }

  readonly getMetaobjectDefinitions: ShopifyDefinitionsApi['getMetaobjectDefinitions'] =
    (...args) => this.definitions.getMetaobjectDefinitions(...args);
  readonly getMetaobjectDefinitionTypes: ShopifyDefinitionsApi['getMetaobjectDefinitionTypes'] =
    (...args) => this.definitions.getMetaobjectDefinitionTypes(...args);
  readonly getMetaobjectFieldDefinitions: ShopifyDefinitionsApi['getMetaobjectFieldDefinitions'] =
    (...args) => this.definitions.getMetaobjectFieldDefinitions(...args);
  readonly getMetafieldDefinitions: ShopifyDefinitionsApi['getMetafieldDefinitions'] =
    (...args) => this.definitions.getMetafieldDefinitions(...args);
  readonly getMetaobjectPagePrefix: ShopifyDefinitionsApi['getMetaobjectPagePrefix'] =
    (...args) => this.definitions.getMetaobjectPagePrefix(...args);
  readonly getMetaobjectCapabilities: ShopifyDefinitionsApi['getMetaobjectCapabilities'] =
    (...args) => this.definitions.getMetaobjectCapabilities(...args);

  readonly saveUrlRedirect: ShopifyRedirectsApi['saveUrlRedirect'] = (
    ...args
  ) => this.redirects.saveUrlRedirect(...args);

  readonly createMetaobject: ShopifyMetaobjectsApi['createMetaobject'] = (
    ...args
  ) => this.metaobjects.createMetaobject(...args);
  readonly updateMetaobject: ShopifyMetaobjectsApi['updateMetaobject'] = (
    ...args
  ) => this.metaobjects.updateMetaobject(...args);
  readonly deleteMetaobject: ShopifyMetaobjectsApi['deleteMetaobject'] = (
    ...args
  ) => this.metaobjects.deleteMetaobject(...args);
  readonly upsertMetaobject: ShopifyMetaobjectsApi['upsertMetaobject'] = (
    ...args
  ) => this.metaobjects.upsertMetaobject(...args);
  readonly saveMetaobject: ShopifyMetaobjectsApi['saveMetaobject'] = (
    ...args
  ) => this.metaobjects.saveMetaobject(...args);

  readonly findCollectionByHandle: ShopifyCollectionsApi['findCollectionByHandle'] =
    (...args) => this.collections.findCollectionByHandle(...args);
  readonly createCollection: ShopifyCollectionsApi['createCollection'] = (
    ...args
  ) => this.collections.createCollection(...args);
  readonly updateCollection: ShopifyCollectionsApi['updateCollection'] = (
    ...args
  ) => this.collections.updateCollection(...args);
  readonly upsertCollection: ShopifyCollectionsApi['upsertCollection'] = (
    ...args
  ) => this.collections.upsertCollection(...args);
  readonly saveCollection: ShopifyCollectionsApi['saveCollection'] = (
    ...args
  ) => this.collections.saveCollection(...args);
  readonly deleteCollection: ShopifyCollectionsApi['deleteCollection'] = (
    ...args
  ) => this.collections.deleteCollection(...args);

  readonly deleteProduct: ShopifyProductsApi['deleteProduct'] = (...args) =>
    this.products.deleteProduct(...args);
  readonly countProducts: ShopifyProductsApi['countProducts'] = (...args) =>
    this.products.countProducts(...args);

  readonly uploadImageFromUrl: ShopifyFilesApi['uploadImageFromUrl'] = (
    ...args
  ) => this.files.uploadImageFromUrl(...args);
  readonly deleteFiles: ShopifyFilesApi['deleteFiles'] = (...args) =>
    this.files.deleteFiles(...args);
  readonly templateSuffixes: ShopifyTemplatesApi['templateSuffixes'] = (
    ...args
  ) => this.templates.templateSuffixes(...args);
  readonly publishedThemeTemplates: ShopifyThemesApi['publishedThemeTemplates'] =
    (...args) => this.themes.publishedThemeTemplates(...args);

  readonly getPublications: ShopifyPublicationsApi['getPublications'] = (
    ...args
  ) => this.publications.getPublications(...args);
  readonly publishCollection: ShopifyPublicationsApi['publishCollection'] = (
    ...args
  ) => this.publications.publishCollection(...args);
  readonly unpublishCollection: ShopifyPublicationsApi['unpublishCollection'] =
    (...args) => this.publications.unpublishCollection(...args);
  readonly getCollectionPublicationStatus: ShopifyPublicationsApi['getCollectionPublicationStatus'] =
    (...args) => this.publications.getCollectionPublicationStatus(...args);

  readonly findMenuByHandle: ShopifyMenusApi['findMenuByHandle'] = (...args) =>
    this.menus.findMenuByHandle(...args);
  readonly createMenu: ShopifyMenusApi['createMenu'] = (...args) =>
    this.menus.createMenu(...args);
  readonly updateMenu: ShopifyMenusApi['updateMenu'] = (...args) =>
    this.menus.updateMenu(...args);
}
