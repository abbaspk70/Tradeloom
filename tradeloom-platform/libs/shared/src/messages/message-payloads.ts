import { withCorrelationId } from '../correlation/correlation-context';
import type { ClientProxy } from '@nestjs/microservices';
import { firstValueFrom, type Observable } from 'rxjs';
import type {
  Provider,
  EmailKind,
  SaveEmailTemplateDto,
  AppProxyRequest,
  AppProxyTenant,
  CreateTradeInRequestDto,
  TradeInRequestQuery,
  UpdateTradeInRequestDto,
  ImageFolder,
  ImageCopyFailureQuery,
  StoredImage,
  BulkImportEntitiesDto,
  BulkImportNodesDto,
  BulkImportServiceTemplatesDto,
  BulkImportServicesDto,
  BulkUpdateServicesDto,
  ChangePasswordDto,
  DeleteAccountDto,
  CreateApiTokenDto,
  CreateDemoDto,
  HandOverDemoDto,
  InviteMemberDto,
  InviteTokenDto,
  AcceptInviteDto,
  ChangeMemberRoleDto,
  SignupReviewQuery,
  OwnerPayingQuery,
  OwnerShopsQuery,
  CreatePlanDto,
  SavePlanDto,
  SetPlanPricesDto,
  ReorderPlansDto,
  SaveBillingSettingsDto,
  SaveRetentionSettingsDto,
  SaveOperatorProfileDto,
  StartCheckoutDto,
  ChangePaidPlanDto,
  SetShopPlanDto,
  SaveChatSettingsDto,
  ChatLookDto,
  ChatWidgetLeadDto,
  ChatWidgetFeedbackDto,
  SaveChatQuestionDto,
  SaveChatSimpleServiceDto,
  ImportChatSimpleServicesDto,
  SaveChatPriceListDto,
  ReadChatPriceListDto,
  AddChatWebPagesDto,
  AddChatSitemapDto,
  UpdateChatWebPageDto,
  ChatLeadQuery,
  ChatConversationQuery,
  UpdateChatLeadDto,
  ConfirmChatBookingDto,
  RegisterOAuthClientDto,
  OAuthAuthorizeDto,
  OAuthTokenDto,
  OAuthRevokeDto,
  ApproveContentChangeSetDto,
  ApproveServiceChangeSetDto,
  EditContentDraftDto,
  EditServiceDraftDto,
  CreateEntityDraftsDto,
  EntityChangeSetQuery,
  ApproveEntityChangeSetDto,
  CreateTradeInDraftsDto,
  CreateChatDraftsDto,
  ChatChangeSetQuery,
  ApproveChatChangeSetDto,
  TradeInChangeSetQuery,
  ApproveTradeInChangeSetDto,
  ApiTokenScope,
  CreateServiceDraftsDto,
  ServiceChangeSetQuery,
  ContentChangeSetQuery,
  CreateContentDraftsDto,
  SaveContentGuidelinesDto,
  NodeQuery,
  ShopifyProductCountQuery,
  SaveBusinessProfileDto,
  CreateShopLocationDto,
  UpdateShopLocationDto,
  CreateAttributeValueDto,
  CreateCollectionRuleOverrideBody,
  CreateCollectionRuleSetTemplateBody,
  CreateEntityAttributeDto,
  ImportEntityAttributesDto,
  CreateEntityDto,
  CreateEntityTypeDto,
  CreateEntityVariantDto,
  CreateExternalConnectionDto,
  CreateFieldMappingDto,
  CreateIntegrationLogDto,
  CreateMappingSetDto,
  MappingPreviewDto,
  CreateNodeDto,
  CreateNodeGroupDto,
  CreateNodeTypeDto,
  CreateServiceDto,
  CreateServiceTemplateDto,
  CreateSyncJobDto,
  CreateSyncResourceDto,
  CreateSyncTargetConfigBody,
  CreateTenantDto,
  ForgotPasswordDto,
  GenerateServiceRequestDto,
  RenameServicesDto,
  LoginDto,
  RefreshTokenDto,
  ReorderEntitiesDto,
  ReorderEntityVariantsDto,
  ReorderFieldMappingsDto,
  ReorderNodeGroupsDto,
  ReorderNodesDto,
  ReorderServiceTemplatesDto,
  ResetPasswordDto,
  ResendVerificationDto,
  VerifyEmailDto,
  SignupDto,
  UpdateAttributeValueDto,
  UpdateCollectionRuleOverrideBody,
  UpdateCollectionRuleSetTemplateBody,
  UpdateEntityAttributeDto,
  UpdateEntityDto,
  UpdateEntityTypeDto,
  UpdateEntityVariantDto,
  UpdateExternalConnectionDto,
  UpdateFieldMappingDto,
  UpdateMappingSetDto,
  UpdateNodeDto,
  UpdateNodeGroupDto,
  UpdateNodeTypeDto,
  UpdateProfileDto,
  UpdateServiceDto,
  UpdateServiceTemplateDto,
  UpdateSyncJobDto,
  EntityQuery,
  ServiceQuery,
  CoverageEntityQuery,
  SyncResourceQuery,
  SyncJobQuery,
  SyncableResourceType,
  IntegrationLogQuery,
  UpdateSyncResourceDto,
  UpdateSyncTargetConfigBody,
  UpdateTenantDto,
  UploadFromUrlBody,
  ValidateTokenDto,
  EntityTypeRecord,
  NodeTypeRecord,
  TenantRecord,
  Demo,
  DemoInterestDto,
  DemoLinkMade,
  DemoSiteRead,
} from '@tradeloom/contracts';
import type {
  CreateCustomFieldDto,
  SaveTradeInSettingsDto,
  SaveTradeInPageTemplatesDto,
  SaveTradeInPageTextDto,
  CreateTradeInQuestionDto,
  UpdateTradeInQuestionDto,
  TradeInPriceQuery,
  SaveTradeInPricesDto,
  BulkImportTradeInPricesDto,
  UpdateCustomFieldDto,
} from '@tradeloom/contracts';
import { MESSAGE_PATTERNS } from '../constants';
import type { ImageUploadJob } from '../events/events.types';
import type { ServiceHealth } from '../health/health.controller';
import type { UploadedImage } from '../interfaces/image.interface';
import type {
  ApiTokenPrincipal,
  ValidatedToken,
} from '../interfaces/user.interface';

/**
 * The payload of every TCP message pattern (docs/tech-debt/typed-tcp-contracts.md).
 *
 * Senders call `sendMessage(client, MESSAGE_PATTERNS.X, payload)`; handlers declare
 * `@Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.X>`. Both ends are checked
 * against the same entry, so renaming a field breaks the build instead of failing at
 * runtime. Adding a pattern to MESSAGE_PATTERNS requires an entry here (see the check
 * at the end of this file).
 */
export interface MessagePayloads {
  [MESSAGE_PATTERNS.SYNC_JOB_CREATE]: {
    tenantId: string;
    dto: CreateSyncJobDto;
  };
  [MESSAGE_PATTERNS.SYNC_JOB_FIND_ALL]: { tenantId: string } & SyncJobQuery;
  [MESSAGE_PATTERNS.SYNC_JOB_FIND_ONE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.SYNC_JOB_UPDATE]: {
    tenantId: string;
    id: string;
    dto: UpdateSyncJobDto;
  };
  [MESSAGE_PATTERNS.SYNC_JOB_DELETE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.PROVIDER_GET_ALL]: EmptyPayload;
  [MESSAGE_PATTERNS.PROVIDER_GET_TARGET_TYPES]: { provider: Provider };
  [MESSAGE_PATTERNS.PROVIDER_GET_TARGET_FIELDS]: {
    provider: Provider;
    targetType: string;
  };
  [MESSAGE_PATTERNS.PROVIDER_GET_TRANSFORMERS]: { provider: Provider };
  [MESSAGE_PATTERNS.PROVIDER_GET_CREDENTIAL_SCHEMA]: { provider: Provider };
  [MESSAGE_PATTERNS.PROVIDER_GET_TARGET_SUBTYPES]: {
    tenantId: string;
    connectionId: string;
    targetType: string;
  };
  [MESSAGE_PATTERNS.PROVIDER_GET_TARGET_SUBTYPE_FIELDS]: {
    tenantId: string;
    connectionId: string;
    targetType: string;
    subtype: string;
  };
  [MESSAGE_PATTERNS.RESOURCE_TYPE_GET_ALL]: EmptyPayload;
  [MESSAGE_PATTERNS.RESOURCE_TYPE_GET_FIELDS]: {
    tenantId: string;
    resourceType: SyncableResourceType;
  };
  [MESSAGE_PATTERNS.SHOPIFY_GET_SALES_CHANNELS]: {
    tenantId: string;
    connectionId: string;
  };
  [MESSAGE_PATTERNS.SHOPIFY_GET_CONFIG]: {
    tenantId: string;
    connectionId: string;
  };
  [MESSAGE_PATTERNS.SHOPIFY_UPDATE_CONFIG]: {
    tenantId: string;
    connectionId: string;
    config: { salesChannelIds?: string[]; autoPublishCollections?: boolean };
  };
  // No tenant: the request names its shop, and the reply says whose it is
  [MESSAGE_PATTERNS.SHOPIFY_APP_PROXY_VERIFY]: AppProxyRequest;
  [MESSAGE_PATTERNS.SHOPIFY_PUBLISH_COLLECTION]: {
    tenantId: string;
    connectionId: string;
    syncResourceId: string;
    publicationIds?: string[];
  };
  [MESSAGE_PATTERNS.SHOPIFY_UNPUBLISH_COLLECTION]: {
    tenantId: string;
    connectionId: string;
    syncResourceId: string;
    publicationIds: string[];
  };
  [MESSAGE_PATTERNS.SHOPIFY_BULK_PUBLISH_COLLECTIONS]: {
    tenantId: string;
    connectionId: string;
    syncResourceIds?: string[];
  };
  [MESSAGE_PATTERNS.SHOPIFY_GET_COLLECTION_PUBLICATION_STATUS]: {
    tenantId: string;
    connectionId: string;
    syncResourceId: string;
  };
  [MESSAGE_PATTERNS.SHOPIFY_GET_MENU]: { tenantId: string; menuHandle: string };
  [MESSAGE_PATTERNS.SHOPIFY_SYNC_MENU]: {
    tenantId: string;
    menuHandle: string;
    menuTitle: string;
    nodeGroupId?: string;
    titleField?: string;
  };
  [MESSAGE_PATTERNS.SHOPIFY_PREVIEW_MENU]: {
    tenantId: string;
    menuHandle: string;
    nodeGroupId?: string;
    titleField?: string;
  };
  [MESSAGE_PATTERNS.SHOPIFY_PRODUCT_COUNT]: {
    tenantId: string;
  } & ShopifyProductCountQuery;
  [MESSAGE_PATTERNS.SHOPIFY_UNUSED_IMAGE_FILES]: {
    tenantId: string;
    connectionId: string;
  };
  [MESSAGE_PATTERNS.SHOPIFY_DELETE_UNUSED_IMAGE_FILES]: {
    tenantId: string;
    connectionId: string;
    ids: string[];
  };
  [MESSAGE_PATTERNS.SHOPIFY_TEMPLATE_CHECK]: {
    tenantId: string;
    connectionId: string;
  };
  [MESSAGE_PATTERNS.SHOPIFY_THEME_TEMPLATES]: {
    tenantId: string;
    connectionId: string;
  };
  [MESSAGE_PATTERNS.MANUAL_SYNC_ENTITY]: { tenantId: string; entityId: string };
  [MESSAGE_PATTERNS.MANUAL_SYNC_NODE]: { tenantId: string; nodeId: string };
  [MESSAGE_PATTERNS.MANUAL_SYNC_SERVICE]: {
    tenantId: string;
    serviceId: string;
  };
  [MESSAGE_PATTERNS.MANUAL_SYNC_LOCATION]: {
    tenantId: string;
    locationId: string;
  };
  [MESSAGE_PATTERNS.MANUAL_SYNC_TRADE_IN]: {
    tenantId: string;
    entityId: string;
  };
  [MESSAGE_PATTERNS.MANUAL_SYNC_BULK]: {
    tenantId: string;
    resourceType: SyncableResourceType;
    options?: {
      entityTypeKey?: string;
      nodeTypeKey?: string;
      serviceTemplateKey?: string;
    };
  };
  [MESSAGE_PATTERNS.MANUAL_SYNC_ALL_ENTITIES]: {
    tenantId: string;
    entityTypeKey?: string;
  };
  [MESSAGE_PATTERNS.MANUAL_SYNC_ALL_NODES]: {
    tenantId: string;
    nodeTypeKey?: string;
  };
  [MESSAGE_PATTERNS.MANUAL_SYNC_ALL_SERVICES]: {
    tenantId: string;
    serviceTemplateKey?: string;
  };
  [MESSAGE_PATTERNS.MANUAL_SYNC_RETRY_RELATIONSHIPS]: {
    tenantId: string;
    provider?: Provider;
  };
  [MESSAGE_PATTERNS.MANUAL_SYNC_FORCE_REBUILD_RELATIONSHIPS]: {
    tenantId: string;
    provider?: Provider;
    resourceType?: string;
    clearFirst?: boolean;
  };
  [MESSAGE_PATTERNS.MANUAL_UNSYNC_ENTITY]: {
    tenantId: string;
    entityId: string;
    deleteFromProvider?: boolean;
    connectionId?: string;
  };
  [MESSAGE_PATTERNS.MANUAL_UNSYNC_NODE]: {
    tenantId: string;
    nodeId: string;
    deleteFromProvider?: boolean;
    connectionId?: string;
  };
  [MESSAGE_PATTERNS.MANUAL_UNSYNC_SERVICE]: {
    tenantId: string;
    serviceId: string;
    deleteFromProvider?: boolean;
    connectionId?: string;
  };
  [MESSAGE_PATTERNS.MANUAL_UNSYNC_BULK]: {
    tenantId: string;
    resourceType: SyncableResourceType;
    resourceIds: string[];
    deleteFromProvider?: boolean;
    connectionId?: string;
  };
  [MESSAGE_PATTERNS.MANUAL_UNSYNC_CLEAR_BY_TYPE]: {
    tenantId: string;
    resourceType: SyncableResourceType;
    provider?: Provider;
  };
  [MESSAGE_PATTERNS.QUEUE_GET_ALL_STATS]: {
    tenantId: string;
    /** Super admins see every tenant's jobs; everyone else only their own */
    allTenants: boolean;
  };
  [MESSAGE_PATTERNS.QUEUE_GET_JOBS]: {
    tenantId: string;
    queueName: string;
    type?: string | string[];
    start?: number;
    end?: number;
  };
  [MESSAGE_PATTERNS.QUEUE_GET_JOB]: {
    tenantId: string;
    queueName: string;
    jobId: string;
  };
  [MESSAGE_PATTERNS.QUEUE_RETRY_JOB]: {
    tenantId: string;
    queueName: string;
    jobId: string;
  };
  [MESSAGE_PATTERNS.QUEUE_RETRY_ALL_FAILED]: {
    tenantId: string;
    queueName: string;
  };
  [MESSAGE_PATTERNS.QUEUE_REMOVE_JOB]: {
    tenantId: string;
    queueName: string;
    jobId: string;
  };
  [MESSAGE_PATTERNS.QUEUE_CLEAN]: {
    queueName: string;
    status: 'completed' | 'failed';
    olderThanMs?: number;
  };
  [MESSAGE_PATTERNS.QUEUE_PAUSE]: { queueName: string };
  [MESSAGE_PATTERNS.QUEUE_RESUME]: { queueName: string };
  [MESSAGE_PATTERNS.QUEUE_GET_DEAD_LETTER_BY_TENANT]: {
    tenantId: string;
    start?: number;
    end?: number;
  };
  [MESSAGE_PATTERNS.QUEUE_REPROCESS_DEAD_LETTER]: {
    tenantId: string;
    jobId: string;
  };
  [MESSAGE_PATTERNS.EXTERNAL_CONNECTION_CREATE]: {
    tenantId: string;
    dto: CreateExternalConnectionDto;
  };
  [MESSAGE_PATTERNS.EXTERNAL_CONNECTION_FIND_ALL]: { tenantId: string };
  [MESSAGE_PATTERNS.EXTERNAL_CONNECTION_FIND_ONE]: {
    tenantId: string;
    id: string;
  };
  [MESSAGE_PATTERNS.EXTERNAL_CONNECTION_UPDATE]: {
    tenantId: string;
    id: string;
    dto: UpdateExternalConnectionDto;
  };
  [MESSAGE_PATTERNS.EXTERNAL_CONNECTION_DELETE]: {
    tenantId: string;
    id: string;
  };
  [MESSAGE_PATTERNS.INTEGRATION_LOG_CREATE]: {
    tenantId: string;
    dto: CreateIntegrationLogDto;
  };
  [MESSAGE_PATTERNS.INTEGRATION_LOG_FIND_ALL]: {
    tenantId: string;
  } & IntegrationLogQuery;
  [MESSAGE_PATTERNS.INTEGRATION_LOG_DELETE_OLD]: {
    tenantId: string;
    olderThanDays: number;
  };
  [MESSAGE_PATTERNS.MAPPING_SET_CREATE]: {
    tenantId: string;
    data: CreateMappingSetDto;
  };
  [MESSAGE_PATTERNS.MAPPING_SET_FIND_ALL]: {
    tenantId: string;
    provider?: Provider;
  };
  [MESSAGE_PATTERNS.MAPPING_SET_FIND_ONE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.MAPPING_SET_UPDATE]: {
    tenantId: string;
    id: string;
    data: UpdateMappingSetDto;
  };
  [MESSAGE_PATTERNS.MAPPING_SET_DELETE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.MAPPING_SET_PREVIEW]: {
    tenantId: string;
    data: MappingPreviewDto;
  };
  [MESSAGE_PATTERNS.FIELD_MAPPING_CREATE]: {
    tenantId: string;
    data: CreateFieldMappingDto;
  };
  [MESSAGE_PATTERNS.FIELD_MAPPING_FIND_ALL]: {
    tenantId: string;
    mappingSetId: string;
  };
  [MESSAGE_PATTERNS.FIELD_MAPPING_FIND_ONE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.FIELD_MAPPING_UPDATE]: {
    tenantId: string;
    id: string;
    data: UpdateFieldMappingDto;
  };
  [MESSAGE_PATTERNS.FIELD_MAPPING_DELETE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.FIELD_MAPPING_REORDER]: {
    tenantId: string;
    mappingSetId: string;
    data: ReorderFieldMappingsDto;
  };
  [MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.FIND_ALL]: {
    tenantId: string;
    provider?: Provider;
    resourceType?: string;
  };
  [MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.FIND_ONE]: {
    tenantId: string;
    id: string;
  };
  [MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.CREATE]: {
    tenantId: string;
    dto: CreateSyncTargetConfigBody;
  };
  [MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.UPDATE]: {
    tenantId: string;
    id: string;
    dto: UpdateSyncTargetConfigBody;
  };
  [MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.DELETE]: {
    tenantId: string;
    id: string;
  };
  [MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.FIND_ALL]: {
    tenantId: string;
    provider?: Provider;
    syncResourceId?: string;
  };
  [MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.FIND_ONE]: {
    tenantId: string;
    id: string;
  };
  [MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.CREATE]: {
    tenantId: string;
    dto: CreateCollectionRuleOverrideBody;
  };
  [MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.UPDATE]: {
    tenantId: string;
    id: string;
    dto: UpdateCollectionRuleOverrideBody;
  };
  [MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.DELETE]: {
    tenantId: string;
    id: string;
  };
  [MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.FIND_ALL]: {
    tenantId: string;
    provider?: Provider;
    resourceType?: string;
  };
  [MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.FIND_ONE]: {
    tenantId: string;
    id: string;
  };
  [MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.CREATE]: {
    tenantId: string;
    dto: CreateCollectionRuleSetTemplateBody;
  };
  [MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.UPDATE]: {
    tenantId: string;
    id: string;
    dto: UpdateCollectionRuleSetTemplateBody;
  };
  [MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.DELETE]: {
    tenantId: string;
    id: string;
  };
  [MESSAGE_PATTERNS.SYNC_RESOURCE_CREATE]: {
    tenantId: string;
    dto: CreateSyncResourceDto;
  };
  [MESSAGE_PATTERNS.SYNC_RESOURCE_FIND_ALL]: {
    tenantId: string;
  } & SyncResourceQuery;
  [MESSAGE_PATTERNS.SYNC_RESOURCE_FIND_ONE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.SYNC_RESOURCE_UPDATE]: {
    tenantId: string;
    id: string;
    dto: UpdateSyncResourceDto;
  };
  [MESSAGE_PATTERNS.SYNC_RESOURCE_DELETE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.NODE_GROUP_CREATE]: {
    tenantId: string;
    dto: CreateNodeGroupDto;
  };
  [MESSAGE_PATTERNS.NODE_GROUP_FIND_ALL]: { tenantId: string };
  [MESSAGE_PATTERNS.NODE_GROUP_FIND_ONE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.NODE_GROUP_UPDATE]: {
    tenantId: string;
    id: string;
    dto: UpdateNodeGroupDto;
  };
  [MESSAGE_PATTERNS.NODE_GROUP_REORDER]: {
    tenantId: string;
    dto: ReorderNodeGroupsDto;
  };
  [MESSAGE_PATTERNS.NODE_GROUP_DELETE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.NODE_TYPE_CREATE]: {
    tenantId: string;
    dto: CreateNodeTypeDto;
  };
  [MESSAGE_PATTERNS.NODE_TYPE_FIND_ALL]: { tenantId: string };
  [MESSAGE_PATTERNS.NODE_TYPE_FIND_ONE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.NODE_TYPE_UPDATE]: {
    tenantId: string;
    id: string;
    dto: UpdateNodeTypeDto;
  };
  [MESSAGE_PATTERNS.NODE_TYPE_REORDER]: { tenantId: string; typeIds: string[] };
  [MESSAGE_PATTERNS.NODE_TYPE_DELETE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.NODE_CREATE]: { tenantId: string; dto: CreateNodeDto };
  [MESSAGE_PATTERNS.NODE_FIND_ALL]: { tenantId: string } & NodeQuery;
  [MESSAGE_PATTERNS.NODE_FIND_ONE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.CONTENT_DRAFTS_CREATE]: {
    tenantId: string;
    userId: string;
    apiTokenId: string | null;
    dto: CreateContentDraftsDto;
  };
  [MESSAGE_PATTERNS.CONTENT_CHANGE_SET_FIND_ALL]: {
    tenantId: string;
  } & ContentChangeSetQuery;
  [MESSAGE_PATTERNS.CONTENT_CHANGE_SET_FIND_ONE]: {
    tenantId: string;
    id: string;
  };
  [MESSAGE_PATTERNS.CONTENT_CHANGE_SET_APPROVE]: {
    tenantId: string;
    id: string;
    userId: string;
    dto: ApproveContentChangeSetDto;
  };
  [MESSAGE_PATTERNS.CONTENT_CHANGE_SET_REJECT]: {
    tenantId: string;
    id: string;
    userId: string;
  };
  [MESSAGE_PATTERNS.CONTENT_DRAFT_EDIT]: {
    tenantId: string;
    id: string;
    draftId: string;
    userId: string;
    dto: EditContentDraftDto;
  };
  [MESSAGE_PATTERNS.SERVICE_DRAFTS_CREATE]: {
    tenantId: string;
    userId: string;
    apiTokenId: string | null;
    /** null: a signed-in person; a token's scopes otherwise (prices need prices:draft) */
    apiTokenScopes: ApiTokenScope[] | null;
    dto: CreateServiceDraftsDto;
  };
  [MESSAGE_PATTERNS.SERVICE_CHANGE_SET_FIND_ALL]: {
    tenantId: string;
  } & ServiceChangeSetQuery;
  [MESSAGE_PATTERNS.SERVICE_CHANGE_SET_FIND_ONE]: {
    tenantId: string;
    id: string;
  };
  [MESSAGE_PATTERNS.SERVICE_CHANGE_SET_APPROVE]: {
    tenantId: string;
    id: string;
    userId: string;
    dto: ApproveServiceChangeSetDto;
  };
  [MESSAGE_PATTERNS.SERVICE_CHANGE_SET_REJECT]: {
    tenantId: string;
    id: string;
    userId: string;
  };
  [MESSAGE_PATTERNS.SERVICE_DRAFT_EDIT]: {
    tenantId: string;
    id: string;
    draftId: string;
    userId: string;
    dto: EditServiceDraftDto;
  };
  [MESSAGE_PATTERNS.ENTITY_DRAFTS_CREATE]: {
    tenantId: string;
    userId: string;
    apiTokenId: string | null;
    dto: CreateEntityDraftsDto;
  };
  [MESSAGE_PATTERNS.ENTITY_CHANGE_SET_FIND_ALL]: {
    tenantId: string;
  } & EntityChangeSetQuery;
  [MESSAGE_PATTERNS.ENTITY_CHANGE_SET_FIND_ONE]: {
    tenantId: string;
    id: string;
  };
  [MESSAGE_PATTERNS.ENTITY_CHANGE_SET_APPROVE]: {
    tenantId: string;
    id: string;
    userId: string;
    dto: ApproveEntityChangeSetDto;
  };
  [MESSAGE_PATTERNS.ENTITY_CHANGE_SET_REJECT]: {
    tenantId: string;
    id: string;
    userId: string;
  };
  [MESSAGE_PATTERNS.TRADE_IN_DRAFTS_CREATE]: {
    tenantId: string;
    userId: string;
    apiTokenId: string | null;
    dto: CreateTradeInDraftsDto;
  };
  [MESSAGE_PATTERNS.TRADE_IN_CHANGE_SET_FIND_ALL]: {
    tenantId: string;
  } & TradeInChangeSetQuery;
  [MESSAGE_PATTERNS.TRADE_IN_CHANGE_SET_FIND_ONE]: {
    tenantId: string;
    id: string;
  };
  [MESSAGE_PATTERNS.TRADE_IN_CHANGE_SET_APPROVE]: {
    tenantId: string;
    id: string;
    userId: string;
    dto: ApproveTradeInChangeSetDto;
  };
  [MESSAGE_PATTERNS.TRADE_IN_CHANGE_SET_REJECT]: {
    tenantId: string;
    id: string;
    userId: string;
  };
  [MESSAGE_PATTERNS.CONTENT_GUIDELINES_GET]: { tenantId: string };
  [MESSAGE_PATTERNS.CONTENT_GUIDELINES_SAVE]: {
    tenantId: string;
    dto: SaveContentGuidelinesDto;
  };
  [MESSAGE_PATTERNS.NODE_FIND_TREE]: { tenantId: string; rootId?: string };
  [MESSAGE_PATTERNS.NODE_UPDATE]: {
    tenantId: string;
    id: string;
    dto: UpdateNodeDto;
  };
  [MESSAGE_PATTERNS.NODE_REORDER]: {
    tenantId: string;
    parentId: string | null;
    dto: ReorderNodesDto;
  };
  [MESSAGE_PATTERNS.NODE_DELETE]: {
    tenantId: string;
    id: string;
    cascade: boolean;
  };
  [MESSAGE_PATTERNS.NODE_DELETE_IMPACT]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.NODE_BULK_IMPORT]: {
    tenantId: string;
    dto: BulkImportNodesDto;
  };
  [MESSAGE_PATTERNS.NODE_UPDATE_IMAGE]: {
    tenantId: string;
    id: string;
    image: string;
    expectedImage: string | null;
  };
  [MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_CREATE]: {
    tenantId: string;
    dto: CreateEntityAttributeDto;
  };
  [MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_FIND_ALL]: { tenantId: string };
  [MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_FIND_ONE]: {
    tenantId: string;
    id: string;
  };
  [MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_UPDATE]: {
    tenantId: string;
    id: string;
    dto: UpdateEntityAttributeDto;
  };
  [MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_REORDER]: {
    tenantId: string;
    attributeIds: string[];
  };
  [MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_DELETE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_IMPORT]: {
    tenantId: string;
    dto: ImportEntityAttributesDto;
  };
  [MESSAGE_PATTERNS.ATTRIBUTE_VALUE_CREATE]: {
    tenantId: string;
    attributeId: string;
    dto: CreateAttributeValueDto;
  };
  [MESSAGE_PATTERNS.ATTRIBUTE_VALUE_FIND_ALL]: {
    tenantId: string;
    attributeId: string;
  };
  [MESSAGE_PATTERNS.ATTRIBUTE_VALUE_FIND_ONE]: {
    tenantId: string;
    attributeId: string;
    id: string;
  };
  [MESSAGE_PATTERNS.ATTRIBUTE_VALUE_UPDATE]: {
    tenantId: string;
    attributeId: string;
    id: string;
    dto: UpdateAttributeValueDto;
  };
  [MESSAGE_PATTERNS.ATTRIBUTE_VALUE_REORDER]: {
    tenantId: string;
    attributeId: string;
    valueIds: string[];
  };
  [MESSAGE_PATTERNS.ATTRIBUTE_VALUE_DELETE]: {
    tenantId: string;
    attributeId: string;
    id: string;
  };
  [MESSAGE_PATTERNS.ENTITY_TYPE_CREATE]: {
    tenantId: string;
    dto: CreateEntityTypeDto;
  };
  [MESSAGE_PATTERNS.ENTITY_TYPE_FIND_ALL]: { tenantId: string };
  [MESSAGE_PATTERNS.ENTITY_TYPE_FIND_ONE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.ENTITY_TYPE_UPDATE]: {
    tenantId: string;
    id: string;
    dto: UpdateEntityTypeDto;
  };
  [MESSAGE_PATTERNS.ENTITY_TYPE_REORDER]: {
    tenantId: string;
    typeIds: string[];
  };
  [MESSAGE_PATTERNS.ENTITY_TYPE_DELETE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_VALUE_GET]: {
    tenantId: string;
    entityId: string;
  };
  [MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_VALUE_FIND_FOR_ENTITIES]: {
    tenantId: string;
    entityIds: string[];
  };
  [MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_VALUE_SET]: {
    tenantId: string;
    entityId: string;
    attributeValueIds: string[];
  };
  [MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_VALUE_ADD]: {
    tenantId: string;
    entityId: string;
    attributeValueId: string;
  };
  [MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_VALUE_REMOVE]: {
    tenantId: string;
    entityId: string;
    attributeValueId: string;
  };
  [MESSAGE_PATTERNS.ENTITY_VARIANT_CREATE]: {
    tenantId: string;
    dto: CreateEntityVariantDto;
  };
  [MESSAGE_PATTERNS.ENTITY_VARIANT_FIND_ALL]: { tenantId: string };
  [MESSAGE_PATTERNS.ENTITY_VARIANT_FIND_ONE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.ENTITY_VARIANT_UPDATE]: {
    tenantId: string;
    id: string;
    dto: UpdateEntityVariantDto;
  };
  [MESSAGE_PATTERNS.ENTITY_VARIANT_REORDER]: {
    tenantId: string;
    dto: ReorderEntityVariantsDto;
  };
  [MESSAGE_PATTERNS.ENTITY_VARIANT_DELETE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.ENTITY_VARIANT_LINK_ENTITY]: {
    tenantId: string;
    entityId: string;
    entityVariantId: string;
  };
  [MESSAGE_PATTERNS.ENTITY_VARIANT_UNLINK_ENTITY]: {
    tenantId: string;
    entityId: string;
    entityVariantId: string;
  };
  [MESSAGE_PATTERNS.ENTITY_VARIANT_GET_ENTITIES]: {
    tenantId: string;
    entityVariantId: string;
  };
  [MESSAGE_PATTERNS.ENTITY_GET_VARIANTS]: {
    tenantId: string;
    entityId: string;
  };
  [MESSAGE_PATTERNS.ENTITY_CREATE]: { tenantId: string; dto: CreateEntityDto };
  [MESSAGE_PATTERNS.ENTITY_FIND_ALL]: { tenantId: string } & EntityQuery;
  [MESSAGE_PATTERNS.ENTITY_FIND_ONE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.ENTITY_FIND_TREE]: { tenantId: string; rootId?: string };
  [MESSAGE_PATTERNS.ENTITY_UPDATE]: {
    tenantId: string;
    id: string;
    dto: UpdateEntityDto;
  };
  [MESSAGE_PATTERNS.ENTITY_REORDER]: {
    tenantId: string;
    parentId: string | null;
    dto: ReorderEntitiesDto;
  };
  [MESSAGE_PATTERNS.ENTITY_DELETE]: {
    tenantId: string;
    id: string;
    cascade: boolean;
  };
  [MESSAGE_PATTERNS.ENTITY_DELETE_IMPACT]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.ENTITY_BULK_IMPORT]: {
    tenantId: string;
    dto: BulkImportEntitiesDto;
  };
  [MESSAGE_PATTERNS.ENTITY_SET_VARIANTS]: {
    tenantId: string;
    entityId: string;
    variantIds: string[];
  };
  [MESSAGE_PATTERNS.ENTITY_UPDATE_IMAGE]: {
    tenantId: string;
    id: string;
    image: string;
    expectedImage: string | null;
  };
  [MESSAGE_PATTERNS.IMAGE_UPLOAD_FROM_URL]: {
    tenantId: string;
  } & UploadFromUrlBody;
  [MESSAGE_PATTERNS.IMAGE_BULK_UPLOAD_FROM_URLS]: {
    tenantId: string;
    items: UploadFromUrlBody[];
  };
  [MESSAGE_PATTERNS.IMAGE_QUEUE_UPLOAD]: ImageUploadJob;
  [MESSAGE_PATTERNS.IMAGE_QUEUE_BULK_UPLOAD]: { jobs: ImageUploadJob[] };
  [MESSAGE_PATTERNS.IMAGE_DELETE]: { tenantId: string; publicId: string };
  [MESSAGE_PATTERNS.IMAGE_GET_INFO]: { tenantId: string; publicId: string };
  [MESSAGE_PATTERNS.IMAGE_SIGN_UPLOAD]: {
    tenantId: string;
    folder: ImageFolder;
  };
  [MESSAGE_PATTERNS.IMAGE_COPY_FAILURES]: {
    tenantId: string;
    resourceType?: ImageCopyFailureQuery['resourceType'];
  };
  [MESSAGE_PATTERNS.IMAGE_COPY_FAILURE_DISMISS]: {
    tenantId: string;
    id: string;
  };
  [MESSAGE_PATTERNS.IMAGE_LIST_TENANT]: { tenantId: string };
  [MESSAGE_PATTERNS.ENTITY_UNUSED_IMAGES]: { tenantId: string };
  [MESSAGE_PATTERNS.ENTITY_DELETE_UNUSED_IMAGES]: {
    tenantId: string;
    publicIds: string[];
  };
  [MESSAGE_PATTERNS.TENANT_CREATE]: CreateTenantDto;
  [MESSAGE_PATTERNS.TENANT_FIND_ALL]: EmptyPayload;
  [MESSAGE_PATTERNS.TENANT_FIND_ONE]: { id: string };
  [MESSAGE_PATTERNS.TENANT_FIND_BY_SLUG]: { slug: string };
  [MESSAGE_PATTERNS.TENANT_UPDATE]: {
    id: string;
    updateTenantDto: UpdateTenantDto;
  };
  [MESSAGE_PATTERNS.TENANT_DELETE]: { id: string };
  [MESSAGE_PATTERNS.RETENTION_SETTINGS_GET]: Record<string, never>;
  [MESSAGE_PATTERNS.RETENTION_SETTINGS_SAVE]: SaveRetentionSettingsDto;
  [MESSAGE_PATTERNS.OPERATOR_PROFILE_GET]: Record<string, never>;
  [MESSAGE_PATTERNS.OPERATOR_PROFILE_SAVE]: SaveOperatorProfileDto;
  [MESSAGE_PATTERNS.BUSINESS_PROFILE_GET]: { tenantId: string };
  [MESSAGE_PATTERNS.BUSINESS_PROFILE_SAVE]: {
    tenantId: string;
    dto: SaveBusinessProfileDto;
  };
  [MESSAGE_PATTERNS.SHOP_LOCATION_FIND_ALL]: { tenantId: string };
  [MESSAGE_PATTERNS.SHOP_LOCATION_FIND_ONE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.SHOP_LOCATION_CREATE]: {
    tenantId: string;
    dto: CreateShopLocationDto;
  };
  [MESSAGE_PATTERNS.SHOP_LOCATION_UPDATE]: {
    tenantId: string;
    id: string;
    dto: UpdateShopLocationDto;
  };
  [MESSAGE_PATTERNS.SHOP_LOCATION_DELETE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.SHOP_LOCATION_REORDER]: { tenantId: string; ids: string[] };
  [MESSAGE_PATTERNS.SERVICE_CREATE]: {
    tenantId: string;
    dto: CreateServiceDto;
  };
  [MESSAGE_PATTERNS.SERVICE_FIND_ALL]: { tenantId: string } & ServiceQuery;
  [MESSAGE_PATTERNS.SERVICE_FIND_ONE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.SERVICE_UPDATE]: {
    tenantId: string;
    id: string;
    dto: UpdateServiceDto;
  };
  [MESSAGE_PATTERNS.SERVICE_DELETE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.SERVICE_BULK_IMPORT]: {
    tenantId: string;
    dto: BulkImportServicesDto;
  };
  [MESSAGE_PATTERNS.SERVICE_BULK_UPDATE]: {
    tenantId: string;
    dto: BulkUpdateServicesDto;
  };
  [MESSAGE_PATTERNS.SERVICE_GENERATE]: {
    tenantId: string;
    dto: GenerateServiceRequestDto;
  };
  [MESSAGE_PATTERNS.SERVICE_RENAME_PREVIEW]: {
    tenantId: string;
    dto: RenameServicesDto;
  };
  [MESSAGE_PATTERNS.SERVICE_RENAME]: {
    tenantId: string;
    dto: RenameServicesDto;
  };
  [MESSAGE_PATTERNS.SERVICE_COVERAGE]: { tenantId: string };
  [MESSAGE_PATTERNS.SERVICE_COVERAGE_ENTITIES]: {
    tenantId: string;
  } & CoverageEntityQuery;
  [MESSAGE_PATTERNS.SERVICE_TEMPLATE_CREATE]: {
    tenantId: string;
    dto: CreateServiceTemplateDto;
  };
  [MESSAGE_PATTERNS.SERVICE_TEMPLATE_FIND_ALL]: { tenantId: string };
  [MESSAGE_PATTERNS.SERVICE_TEMPLATE_FIND_ONE]: {
    tenantId: string;
    id: string;
  };
  [MESSAGE_PATTERNS.SERVICE_TEMPLATE_UPDATE]: {
    tenantId: string;
    id: string;
    dto: UpdateServiceTemplateDto;
  };
  [MESSAGE_PATTERNS.SERVICE_TEMPLATE_REORDER]: {
    tenantId: string;
    dto: ReorderServiceTemplatesDto;
  };
  [MESSAGE_PATTERNS.SERVICE_TEMPLATE_DELETE]: {
    tenantId: string;
    id: string;
    cascade: boolean;
  };
  [MESSAGE_PATTERNS.SERVICE_TEMPLATE_DELETE_IMPACT]: {
    tenantId: string;
    id: string;
  };
  [MESSAGE_PATTERNS.SERVICE_TEMPLATE_BULK_IMPORT]: {
    tenantId: string;
    dto: BulkImportServiceTemplatesDto;
  };
  [MESSAGE_PATTERNS.CUSTOM_FIELD_CREATE]: {
    tenantId: string;
    dto: CreateCustomFieldDto;
  };
  [MESSAGE_PATTERNS.CUSTOM_FIELD_FIND_ALL]: { tenantId: string };
  [MESSAGE_PATTERNS.CUSTOM_FIELD_UPDATE]: {
    tenantId: string;
    id: string;
    dto: UpdateCustomFieldDto;
  };
  [MESSAGE_PATTERNS.CUSTOM_FIELD_REORDER]: { tenantId: string; ids: string[] };
  [MESSAGE_PATTERNS.CUSTOM_FIELD_USAGE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.CUSTOM_FIELD_DELETE]: {
    tenantId: string;
    id: string;
    cascade: boolean;
  };
  [MESSAGE_PATTERNS.TRADE_IN_SETTINGS_GET]: { tenantId: string };
  [MESSAGE_PATTERNS.TRADE_IN_SETTINGS_SAVE]: {
    tenantId: string;
    dto: SaveTradeInSettingsDto;
  };
  [MESSAGE_PATTERNS.TRADE_IN_QUESTION_FIND_ALL]: { tenantId: string };
  [MESSAGE_PATTERNS.TRADE_IN_QUESTION_CREATE]: {
    tenantId: string;
    dto: CreateTradeInQuestionDto;
  };
  [MESSAGE_PATTERNS.TRADE_IN_QUESTION_UPDATE]: {
    tenantId: string;
    id: string;
    dto: UpdateTradeInQuestionDto;
  };
  [MESSAGE_PATTERNS.TRADE_IN_QUESTION_REORDER]: {
    tenantId: string;
    ids: string[];
  };
  [MESSAGE_PATTERNS.TRADE_IN_QUESTION_DELETE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.TRADE_IN_PRICE_FIND]: {
    tenantId: string;
    query: TradeInPriceQuery;
  };
  [MESSAGE_PATTERNS.TRADE_IN_PRICE_SAVE]: {
    tenantId: string;
    entityId: string;
    dto: SaveTradeInPricesDto;
  };
  [MESSAGE_PATTERNS.TRADE_IN_PRICE_IMPORT]: {
    tenantId: string;
    dto: BulkImportTradeInPricesDto;
  };
  [MESSAGE_PATTERNS.TRADE_IN_DEVICE]: { tenantId: string; entityId: string };
  [MESSAGE_PATTERNS.TRADE_IN_PAGE_TEMPLATES_GET]: { tenantId: string };
  [MESSAGE_PATTERNS.TRADE_IN_PAGE_TEMPLATES_SAVE]: {
    tenantId: string;
    dto: SaveTradeInPageTemplatesDto;
  };
  [MESSAGE_PATTERNS.TRADE_IN_PAGE_GET]: { tenantId: string; entityId: string };
  [MESSAGE_PATTERNS.TRADE_IN_PAGE_SAVE]: {
    tenantId: string;
    entityId: string;
    dto: SaveTradeInPageTextDto;
  };
  [MESSAGE_PATTERNS.TRADE_IN_REQUEST_CREATE]: {
    tenantId: string;
    // The logged-in store customer, from the app proxy's signed query
    shopifyCustomerId: string | null;
    dto: CreateTradeInRequestDto;
  };
  [MESSAGE_PATTERNS.TRADE_IN_REQUEST_FIND_ALL]: {
    tenantId: string;
    query: TradeInRequestQuery;
  };
  [MESSAGE_PATTERNS.TRADE_IN_REQUEST_FIND_ONE]: {
    tenantId: string;
    id: string;
  };
  [MESSAGE_PATTERNS.TRADE_IN_REQUEST_UPDATE]: {
    tenantId: string;
    id: string;
    dto: UpdateTradeInRequestDto;
  };
  [MESSAGE_PATTERNS.TRADE_IN_REQUEST_DELETE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.AUTH_LOGIN]: LoginDto;
  [MESSAGE_PATTERNS.AUTH_SIGNUP]: SignupDto;
  [MESSAGE_PATTERNS.AUTH_VALIDATE_TOKEN]: ValidateTokenDto;
  [MESSAGE_PATTERNS.AUTH_REFRESH_TOKEN]: RefreshTokenDto;
  [MESSAGE_PATTERNS.AUTH_GET_USER]: { userId: string; tenantId: string };
  [MESSAGE_PATTERNS.AUTH_FORGOT_PASSWORD]: ForgotPasswordDto;
  [MESSAGE_PATTERNS.AUTH_RESET_PASSWORD]: ResetPasswordDto;
  [MESSAGE_PATTERNS.AUTH_VERIFY_EMAIL]: VerifyEmailDto;
  [MESSAGE_PATTERNS.AUTH_RESEND_VERIFICATION]: ResendVerificationDto;
  [MESSAGE_PATTERNS.AUTH_UPDATE_PROFILE]: {
    userId: string;
    dto: UpdateProfileDto;
  };
  [MESSAGE_PATTERNS.AUTH_CHANGE_PASSWORD]: {
    userId: string;
    dto: ChangePasswordDto;
  };
  [MESSAGE_PATTERNS.AUTH_MY_DATA]: { tenantId: string; userId: string };
  [MESSAGE_PATTERNS.AUTH_DELETE_ACCOUNT]: {
    tenantId: string;
    userId: string;
    dto: DeleteAccountDto;
  };
  [MESSAGE_PATTERNS.AUTH_VALIDATE_API_TOKEN]: { token: string };
  [MESSAGE_PATTERNS.AUTH_API_TOKEN_CREATE]: {
    tenantId: string;
    userId: string;
    dto: CreateApiTokenDto;
  };
  [MESSAGE_PATTERNS.AUTH_API_TOKEN_FIND_ALL]: { tenantId: string };
  [MESSAGE_PATTERNS.AUTH_API_TOKEN_REVOKE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.AUTH_API_TOKEN_FIND_OWN]: {
    tenantId: string;
    userId: string;
  };
  [MESSAGE_PATTERNS.AUTH_API_TOKEN_REVOKE_OWN]: {
    tenantId: string;
    userId: string;
    id: string;
  };
  [MESSAGE_PATTERNS.SIGNUP_REVIEW_LIST]: SignupReviewQuery;
  /** tenantId: the shop reviewed; the reviewer is a super admin of another shop */
  [MESSAGE_PATTERNS.SIGNUP_REVIEW_APPROVE]: {
    tenantId: string;
    reviewerId: string;
    reviewerTenantId: string;
  };
  [MESSAGE_PATTERNS.SIGNUP_REVIEW_REJECT]: {
    tenantId: string;
    reviewerId: string;
    reviewerTenantId: string;
  };
  // Demo shops (super admins, at the gateway). No tenantId on list and create: the operator
  // acts across shops; the rest name the demo, refused (404) for a shop that is not one
  [MESSAGE_PATTERNS.DEMO_LIST]: Record<string, never>;
  [MESSAGE_PATTERNS.DEMO_CREATE]: CreateDemoDto;
  // Keeps a demo DEMO_DAYS from now (go-to-market.md M3)
  [MESSAGE_PATTERNS.DEMO_EXTEND]: { tenantId: string };
  [MESSAGE_PATTERNS.DEMO_HAND_OVER]: {
    tenantId: string;
    operatorId: string;
    dto: HandOverDemoDto;
  };
  [MESSAGE_PATTERNS.DEMO_DELETE]: { tenantId: string };
  [MESSAGE_PATTERNS.CHAT_DEMO_READ_SITE]: { tenantId: string };
  [MESSAGE_PATTERNS.CHAT_DEMO_PAGES]: { tenantId: string };
  [MESSAGE_PATTERNS.CHAT_DEMO_SERVICES]: { tenantId: string };
  [MESSAGE_PATTERNS.CHAT_DEMO_SERVICE_IMPORT]: {
    tenantId: string;
    dto: ImportChatSimpleServicesDto;
  };
  [MESSAGE_PATTERNS.CHAT_DEMO_TRY]: {
    tenantId: string;
    conversationId?: string | null;
    message: string;
  };
  [MESSAGE_PATTERNS.CHAT_DEMO_LINK_MAKE]: { tenantId: string };
  [MESSAGE_PATTERNS.CHAT_DEMO_LINK_OFF]: { tenantId: string };
  [MESSAGE_PATTERNS.CHAT_DEMO_LINK_STATE]: { tenantId: string };
  [MESSAGE_PATTERNS.CHAT_DEMO_SUGGESTIONS]: {
    tenantId: string;
    suggestions: string[];
  };
  // The demo's public page: no tenant yet, the link's secret decides it
  [MESSAGE_PATTERNS.CHAT_DEMO_LINK_PAGE]: { secret: string };
  [MESSAGE_PATTERNS.CHAT_DEMO_LINK_ASK]: {
    secret: string;
    conversationId?: string | null;
    message: string;
  };
  [MESSAGE_PATTERNS.CHAT_DEMO_LINK_INTEREST]: { dto: DemoInterestDto };
  // Billing (billing-service). No tenantId: platform data, or the owner area's cross-shop
  // reads and writes (super admins, at the gateway)
  [MESSAGE_PATTERNS.PLAN_LIST_OFFERED]: Record<string, never>;
  [MESSAGE_PATTERNS.PLAN_LIST]: Record<string, never>;
  [MESSAGE_PATTERNS.PLAN_CREATE]: CreatePlanDto;
  [MESSAGE_PATTERNS.PLAN_UPDATE]: { key: string; dto: SavePlanDto };
  [MESSAGE_PATTERNS.PLAN_DELETE]: { key: string };
  [MESSAGE_PATTERNS.PLAN_SET_PRICES]: { key: string; dto: SetPlanPricesDto };
  [MESSAGE_PATTERNS.PLAN_REORDER]: ReorderPlansDto;
  [MESSAGE_PATTERNS.PLAN_PRICE_MOVES_GET]: { key: string };
  [MESSAGE_PATTERNS.PLAN_PRICE_MOVES_START]: { key: string };
  [MESSAGE_PATTERNS.BILLING_SETTINGS_GET]: Record<string, never>;
  [MESSAGE_PATTERNS.BILLING_SETTINGS_SAVE]: SaveBillingSettingsDto;
  [MESSAGE_PATTERNS.OWNER_SHOP_LIST]: OwnerShopsQuery;
  [MESSAGE_PATTERNS.OWNER_BILLING_GET]: Record<string, never>;
  [MESSAGE_PATTERNS.OWNER_BILLING_PAYING]: OwnerPayingQuery;
  /** tenantId: the shop changed; never the operator's own (reviewerTenantId) */
  [MESSAGE_PATTERNS.OWNER_SHOP_SET_PLAN]: {
    tenantId: string;
    reviewerId: string;
    reviewerTenantId: string;
    dto: SetShopPlanDto;
  };
  // The shop's own billing (Settings → Billing, admins at the gateway)
  [MESSAGE_PATTERNS.BILLING_SHOP_GET]: { tenantId: string };
  [MESSAGE_PATTERNS.BILLING_CHECKOUT_START]: {
    tenantId: string;
    userId: string;
    dto: StartCheckoutDto;
  };
  [MESSAGE_PATTERNS.BILLING_PORTAL_OPEN]: { tenantId: string };
  /** Checkout for one pack of extra chat messages, this month */
  [MESSAGE_PATTERNS.BILLING_PACK_BUY]: { tenantId: string; userId: string };
  [MESSAGE_PATTERNS.BILLING_PLAN_CHANGE]: {
    tenantId: string;
    userId: string;
    dto: ChangePaidPlanDto;
  };
  /** Stripe's webhook as received: the raw body (its signature covers the exact bytes) and its Stripe-Signature header */
  [MESSAGE_PATTERNS.BILLING_STRIPE_WEBHOOK]: {
    payload: string;
    signature: string;
  };
  [MESSAGE_PATTERNS.TEAM_LIST]: { tenantId: string };
  [MESSAGE_PATTERNS.TEAM_INVITE]: {
    tenantId: string;
    actorUserId: string;
    dto: InviteMemberDto;
  };
  [MESSAGE_PATTERNS.TEAM_INVITE_RESEND]: {
    tenantId: string;
    actorUserId: string;
    id: string;
  };
  [MESSAGE_PATTERNS.TEAM_INVITE_CANCEL]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.TEAM_INVITE_INFO]: InviteTokenDto;
  [MESSAGE_PATTERNS.TEAM_INVITE_ACCEPT]: AcceptInviteDto;
  [MESSAGE_PATTERNS.TEAM_MEMBER_ROLE]: {
    tenantId: string;
    actorUserId: string;
    userId: string;
    dto: ChangeMemberRoleDto;
  };
  [MESSAGE_PATTERNS.OAUTH_CLIENT_REGISTER]: RegisterOAuthClientDto;
  [MESSAGE_PATTERNS.OAUTH_CLIENT_GET]: { clientId: string };
  [MESSAGE_PATTERNS.OAUTH_AUTHORIZE]: {
    tenantId: string;
    userId: string;
    dto: OAuthAuthorizeDto;
  };
  [MESSAGE_PATTERNS.OAUTH_TOKEN]: OAuthTokenDto;
  [MESSAGE_PATTERNS.OAUTH_REVOKE]: OAuthRevokeDto;
  [MESSAGE_PATTERNS.OAUTH_TOKEN_INFO]: { tenantId: string; apiTokenId: string };
  [MESSAGE_PATTERNS.TEAM_MEMBER_REMOVE]: {
    tenantId: string;
    actorUserId: string;
    userId: string;
  };
  [MESSAGE_PATTERNS.HEALTH_CHECK]: EmptyPayload;
  [MESSAGE_PATTERNS.EMAIL_LIST_FOR]: {
    tenantId: string;
    resourceType: string;
    resourceId: string;
  };
  [MESSAGE_PATTERNS.EMAIL_RETRY]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.CHAT_SETTINGS_GET]: { tenantId: string };
  [MESSAGE_PATTERNS.CHAT_SETTINGS_SAVE]: {
    tenantId: string;
    dto: SaveChatSettingsDto;
  };
  [MESSAGE_PATTERNS.CHAT_LOOK_SAVE]: {
    tenantId: string;
    dto: ChatLookDto;
  };
  [MESSAGE_PATTERNS.CHAT_KEY_LIST]: { tenantId: string };
  [MESSAGE_PATTERNS.CHAT_KEY_CREATE]: { tenantId: string };
  [MESSAGE_PATTERNS.CHAT_KEY_REVOKE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.CHAT_DRAFTS_CREATE]: {
    tenantId: string;
    userId: string;
    apiTokenId: string | null;
    dto: CreateChatDraftsDto;
  };
  [MESSAGE_PATTERNS.CHAT_CHANGE_SET_FIND_ALL]: {
    tenantId: string;
  } & ChatChangeSetQuery;
  [MESSAGE_PATTERNS.CHAT_CHANGE_SET_FIND_ONE]: {
    tenantId: string;
    id: string;
  };
  [MESSAGE_PATTERNS.CHAT_CHANGE_SET_APPROVE]: {
    tenantId: string;
    id: string;
    userId: string;
    dto: ApproveChatChangeSetDto;
  };
  [MESSAGE_PATTERNS.CHAT_CHANGE_SET_REJECT]: {
    tenantId: string;
    id: string;
    userId: string;
  };
  [MESSAGE_PATTERNS.CHAT_QUESTION_LIST]: { tenantId: string };
  [MESSAGE_PATTERNS.CHAT_QUESTION_CREATE]: {
    tenantId: string;
    dto: SaveChatQuestionDto;
  };
  [MESSAGE_PATTERNS.CHAT_QUESTION_UPDATE]: {
    tenantId: string;
    id: string;
    dto: SaveChatQuestionDto;
  };
  [MESSAGE_PATTERNS.CHAT_QUESTION_DELETE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.CHAT_SIMPLE_SERVICE_LIST]: { tenantId: string };
  [MESSAGE_PATTERNS.CHAT_SIMPLE_SERVICE_CREATE]: {
    tenantId: string;
    dto: SaveChatSimpleServiceDto;
  };
  [MESSAGE_PATTERNS.CHAT_SIMPLE_SERVICE_UPDATE]: {
    tenantId: string;
    id: string;
    dto: SaveChatSimpleServiceDto;
  };
  [MESSAGE_PATTERNS.CHAT_SIMPLE_SERVICE_IMPORT]: {
    tenantId: string;
    dto: ImportChatSimpleServicesDto;
  };
  [MESSAGE_PATTERNS.CHAT_SIMPLE_SERVICE_DELETE]: {
    tenantId: string;
    id: string;
  };
  [MESSAGE_PATTERNS.CHAT_PRICE_LIST_GET]: { tenantId: string };
  [MESSAGE_PATTERNS.CHAT_PRICE_LIST_SAVE]: {
    tenantId: string;
    dto: SaveChatPriceListDto;
  };
  [MESSAGE_PATTERNS.CHAT_PRICE_LIST_READ]: {
    tenantId: string;
    dto: ReadChatPriceListDto;
  };
  [MESSAGE_PATTERNS.CHAT_WEB_PAGE_LIST]: { tenantId: string };
  [MESSAGE_PATTERNS.CHAT_WEB_PAGE_ADD]: {
    tenantId: string;
    dto: AddChatWebPagesDto;
  };
  [MESSAGE_PATTERNS.CHAT_WEB_PAGE_ADD_SITEMAP]: {
    tenantId: string;
    dto: AddChatSitemapDto;
  };
  [MESSAGE_PATTERNS.CHAT_WEB_PAGE_UPDATE]: {
    tenantId: string;
    id: string;
    dto: UpdateChatWebPageDto;
  };
  [MESSAGE_PATTERNS.CHAT_WEB_PAGE_READ]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.CHAT_WEB_PAGE_DELETE]: { tenantId: string; id: string };
  [MESSAGE_PATTERNS.CHAT_LEAD_LIST]: { tenantId: string; query: ChatLeadQuery };
  [MESSAGE_PATTERNS.CHAT_LEAD_GET]: { tenantId: string; id: string };
  // userId: the team member setting the status (shown with the lead)
  [MESSAGE_PATTERNS.CHAT_LEAD_UPDATE]: {
    tenantId: string;
    id: string;
    userId: string;
    dto: UpdateChatLeadDto;
  };
  [MESSAGE_PATTERNS.CHAT_LEAD_BOOK]: {
    tenantId: string;
    id: string;
    userId: string;
    dto: ConfirmChatBookingDto;
  };
  [MESSAGE_PATTERNS.CHAT_CONVERSATION_LIST]: {
    tenantId: string;
    query: ChatConversationQuery;
  };
  [MESSAGE_PATTERNS.CHAT_CONVERSATION_GET]: { tenantId: string; id: string };
  // A privacy request: the conversation, its messages and its contact form; userId for the log
  [MESSAGE_PATTERNS.CHAT_CONVERSATION_DELETE]: {
    tenantId: string;
    id: string;
    userId: string;
  };
  [MESSAGE_PATTERNS.CHAT_UNANSWERED]: { tenantId: string };
  [MESSAGE_PATTERNS.CHAT_STATISTICS]: { tenantId: string };
  [MESSAGE_PATTERNS.CHAT_KNOWLEDGE_SUMMARY]: { tenantId: string };
  [MESSAGE_PATTERNS.CHAT_KNOWLEDGE_REBUILD]: { tenantId: string };
  // A visitor's message; the gateway decides the shop (JWT for Try it, the key for the widget)
  [MESSAGE_PATTERNS.CHAT_REPLY]: {
    tenantId: string;
    channel: 'widget' | 'try';
    conversationId?: string | null;
    message: string;
  };
  [MESSAGE_PATTERNS.CHAT_USAGE]: { tenantId: string };
  // The widget's public routes: no tenant yet, the key decides it (with the Origin)
  [MESSAGE_PATTERNS.CHAT_WIDGET_CONFIG]: { key: string; origin: string | null };
  [MESSAGE_PATTERNS.CHAT_WIDGET_MESSAGE]: {
    key: string;
    origin: string | null;
    conversationId?: string | null;
    message: string;
  };
  [MESSAGE_PATTERNS.CHAT_WIDGET_LEAD]: {
    key: string;
    origin: string | null;
    dto: ChatWidgetLeadDto;
  };
  [MESSAGE_PATTERNS.CHAT_WIDGET_FEEDBACK]: {
    key: string;
    origin: string | null;
    dto: ChatWidgetFeedbackDto;
  };
  [MESSAGE_PATTERNS.EMAIL_TEMPLATE_LIST]: { tenantId: string };
  [MESSAGE_PATTERNS.EMAIL_TEMPLATE_SAVE]: {
    tenantId: string;
    kind: EmailKind;
    dto: SaveEmailTemplateDto;
  };
  [MESSAGE_PATTERNS.EMAIL_TEMPLATE_RESET]: {
    tenantId: string;
    kind: EmailKind;
  };
  [MESSAGE_PATTERNS.EMAIL_TEMPLATE_PREVIEW]: {
    tenantId: string;
    kind: EmailKind;
    dto: SaveEmailTemplateDto;
  };
}

/** Payload of patterns whose handler takes none; senders pass `{}`. */
export type EmptyPayload = Record<string, never>;

export type MessagePattern = keyof MessagePayloads;
export type MessagePayload<P extends MessagePattern> = MessagePayloads[P];

/**
 * Results the sender reads. Every other result is `unknown` to the sender: the gateway
 * passes it through to the HTTP response (response shapes:
 * docs/tech-debt/response-contracts.md).
 */
export interface MessageResults {
  [MESSAGE_PATTERNS.AUTH_VALIDATE_TOKEN]: ValidatedToken | null;
  [MESSAGE_PATTERNS.AUTH_VALIDATE_API_TOKEN]: ApiTokenPrincipal | null;
  [MESSAGE_PATTERNS.TENANT_FIND_ONE]: TenantRecord;
  // The gateway reads the demo's id to read its site next
  [MESSAGE_PATTERNS.DEMO_CREATE]: Demo;
  // ...and returns what reading it queued with the demo
  [MESSAGE_PATTERNS.CHAT_DEMO_READ_SITE]: DemoSiteRead;
  // The secret is shown once, by the gateway, to the operator
  [MESSAGE_PATTERNS.CHAT_DEMO_LINK_MAKE]: DemoLinkMade;
  [MESSAGE_PATTERNS.TENANT_FIND_BY_SLUG]: TenantRecord;
  [MESSAGE_PATTERNS.ENTITY_TYPE_FIND_ALL]: EntityTypeRecord[];
  [MESSAGE_PATTERNS.NODE_TYPE_FIND_ALL]: NodeTypeRecord[];
  [MESSAGE_PATTERNS.IMAGE_UPLOAD_FROM_URL]: UploadedImage;
  [MESSAGE_PATTERNS.IMAGE_LIST_TENANT]: StoredImage[];
  [MESSAGE_PATTERNS.IMAGE_DELETE]: boolean;
  [MESSAGE_PATTERNS.SHOPIFY_APP_PROXY_VERIFY]: AppProxyTenant;
  [MESSAGE_PATTERNS.HEALTH_CHECK]: ServiceHealth;
}

export type MessageResult<P extends MessagePattern> =
  P extends keyof MessageResults ? MessageResults[P] : unknown;

/** Sends a typed TCP message; use `message$` when the call needs rxjs operators (timeout). */
export function sendMessage<P extends MessagePattern>(
  client: ClientProxy,
  pattern: P,
  payload: MessagePayload<P>,
): Promise<MessageResult<P>> {
  return firstValueFrom(message$(client, pattern, payload));
}

export function message$<P extends MessagePattern>(
  client: ClientProxy,
  pattern: P,
  payload: MessagePayload<P>,
): Observable<MessageResult<P>> {
  // The receiving service's CorrelationInterceptor strips the id again
  return client.send<MessageResult<P>, MessagePayload<P>>(
    pattern,
    withCorrelationId(payload),
  );
}

// Every MESSAGE_PATTERNS value has an entry and every entry is a pattern
type PatternValues<T> = T extends string
  ? T
  : { [K in keyof T]: PatternValues<T[K]> }[keyof T];
type AllPatterns = PatternValues<typeof MESSAGE_PATTERNS>;
export const MESSAGE_PAYLOADS_COMPLETE: [
  Exclude<AllPatterns, MessagePattern>,
  Exclude<MessagePattern, AllPatterns>,
] extends [never, never]
  ? true
  : never = true;
