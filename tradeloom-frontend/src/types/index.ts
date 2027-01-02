import type { z } from 'zod';
import type * as Contracts from '@tradeloom/contracts';

// Request shapes come from the shared Zod contracts (what the gateway validates).
// Auth types
export type User = Contracts.CurrentUserResponse;

export type AuthTokens = Contracts.TokenResponse;

export type LoginCredentials = z.input<typeof Contracts.LoginSchema>;

export type SignupData = z.input<typeof Contracts.SignupSchema>;

// EntityType types
export type EntityType = Contracts.EntityTypeResponse;

export type CreateEntityTypeData = z.input<typeof Contracts.CreateEntityTypeSchema>;

export type UpdateEntityTypeData = z.input<typeof Contracts.UpdateEntityTypeSchema>;

// NodeType types
export type NodeType = Contracts.NodeTypeResponse;

export type CreateNodeTypeData = z.input<typeof Contracts.CreateNodeTypeSchema>;

export type UpdateNodeTypeData = z.input<typeof Contracts.UpdateNodeTypeSchema>;

// Entity types
export type Entity = Contracts.EntityResponse;

// Link between an entity and an entity variant
export type EntityEntityVariant = Contracts.EntityEntityVariantRecord;

export type EntityTreeNode = Contracts.EntityTreeNodeResponse;

// Query params are coerced from strings, so callers build the parsed (output) type
export type EntityPageQuery = Partial<Contracts.EntityQuery>;

export type CreateEntityData = z.input<typeof Contracts.CreateEntitySchema>;

export type UpdateEntityData = z.input<typeof Contracts.UpdateEntitySchema>;

// CSV import rows are not validated at the gateway, so they are interfaces, not schemas
export type BulkImportEntityRow = Contracts.BulkCreateEntityDto;

// EntityVariant types
export type EntityVariant = Contracts.EntityVariantResponse;

export type CreateEntityVariantData = z.input<typeof Contracts.CreateEntityVariantSchema>;

export type UpdateEntityVariantData = z.input<typeof Contracts.UpdateEntityVariantSchema>;

// NodeGroup types
export type NodeGroup = Contracts.NodeGroupResponse;

export type CreateNodeGroupData = z.input<typeof Contracts.CreateNodeGroupSchema>;

export type UpdateNodeGroupData = z.input<typeof Contracts.UpdateNodeGroupSchema>;

// Node types
export type Node = Contracts.NodeResponse;

export type NodeTreeNode = Contracts.NodeTreeNodeResponse;
export type NodePageQuery = Partial<Contracts.NodeQuery>;

export type CreateNodeData = z.input<typeof Contracts.CreateNodeSchema>;

export type UpdateNodeData = z.input<typeof Contracts.UpdateNodeSchema>;

export type BulkImportNodeRow = Contracts.BulkCreateNodeDto;

// Service types
export enum AttributeType {
  STRING = 'string',
  NUMBER = 'number',
  BOOLEAN = 'boolean',
  SELECT = 'select',
  JSON = 'json',
  RICHTEXT = 'richtext',
}

export enum UiComponent {
  INPUT = 'input',
  TEXTAREA = 'textarea',
  SELECT = 'select',
  EDITOR = 'editor',
}

// ==================== ServiceTemplate Types ====================

export type ServiceTemplate = Contracts.ServiceTemplateResponse;

export type CreateServiceTemplateData = z.input<typeof Contracts.CreateServiceTemplateSchema>;

export type UpdateServiceTemplateData = z.input<typeof Contracts.UpdateServiceTemplateSchema>;

export type BulkImportServiceTemplateRow = z.input<typeof Contracts.BulkCreateServiceTemplateSchema>;

// ==================== Service Types ====================

export type Service = Contracts.ServiceResponse;

// Query params are coerced from strings, so callers build the parsed (output) type
export type ServicePageQuery = Partial<Contracts.ServiceQuery>;
export type CoverageEntityQuery = Partial<Contracts.CoverageEntityQuery>;
export type CoverageSummary = Contracts.CoverageSummary;
export type CoverageEntity = Contracts.CoverageEntity;

export type CreateServiceData = z.input<typeof Contracts.CreateServiceSchema>;

export type UpdateServiceData = z.input<typeof Contracts.UpdateServiceSchema>;

export type BulkImportServiceRow = z.input<typeof Contracts.BulkCreateServiceSchema>;
export type BulkUpdateServicesData = z.input<typeof Contracts.BulkUpdateServicesSchema>;
export type PartAvailability = Contracts.PartAvailability;

// ==================== Custom Field Types ====================

export type BusinessProfile = Contracts.BusinessProfile;
export type SaveBusinessProfileData = z.input<typeof Contracts.SaveBusinessProfileSchema>;
export type Locale = Contracts.Locale;
export type ShopLocation = Contracts.ShopLocation;
export type OpeningHours = Contracts.OpeningHours;
export type Weekday = Contracts.Weekday;
export type CreateShopLocationData = z.input<typeof Contracts.CreateShopLocationSchema>;
export type UpdateShopLocationData = z.input<typeof Contracts.UpdateShopLocationSchema>;

export type ApiToken = Contracts.ApiToken;
export type CreateApiTokenData = z.input<typeof Contracts.CreateApiTokenSchema>;

export type TeamRole = Contracts.TeamRole;
export type Team = Contracts.Team;
export type TeamMember = Contracts.TeamMember;
export type TeamInvite = Contracts.TeamInvite;
export type InviteInfo = Contracts.InviteInfo;
export type InviteMemberData = z.input<typeof Contracts.InviteMemberSchema>;
export type OAuthClient = Contracts.OAuthClient;
export type OAuthAuthorizeData = z.input<typeof Contracts.OAuthAuthorizeSchema>;

export type ContentGuidelines = Contracts.ContentGuidelines;
export type SaveContentGuidelinesData = z.input<typeof Contracts.SaveContentGuidelinesSchema>;
export type ContentChangeSet = Contracts.ContentChangeSet;
export type ContentChangeSetSummary = Contracts.ContentChangeSetSummary;
export type ContentChangeSetPageQuery = Partial<Contracts.ContentChangeSetQuery>;
export type ContentDraft = Contracts.ContentDraft;
export type ServiceChangeSet = Contracts.ServiceChangeSet;
export type ServiceChangeSetSummary = Contracts.ServiceChangeSetSummary;
export type ServiceChangeSetPageQuery = Partial<Contracts.ServiceChangeSetQuery>;
export type ServiceDraft = Contracts.ServiceDraft;
export type EntityChangeSet = Contracts.EntityChangeSet;
export type EntityChangeSetSummary = Contracts.EntityChangeSetSummary;
export type EntityChangeSetPageQuery = Partial<Contracts.EntityChangeSetQuery>;
export type EntityDraft = Contracts.EntityDraft;
export type TradeInChangeSet = Contracts.TradeInChangeSet;
export type TradeInChangeSetSummary = Contracts.TradeInChangeSetSummary;
export type TradeInChangeSetPageQuery = Partial<Contracts.TradeInChangeSetQuery>;
export type TradeInDraft = Contracts.TradeInDraft;
export type ChatChangeSet = Contracts.ChatChangeSet;
export type ChatChangeSetSummary = Contracts.ChatChangeSetSummary;
export type ChatChangeSetPageQuery = Partial<Contracts.ChatChangeSetQuery>;
export type ChatDraft = Contracts.ChatDraft;

export type CustomField = Contracts.CustomFieldResponse;
export type CustomFieldUsage = Contracts.CustomFieldUsage;
export type CustomFieldType = Contracts.CustomFieldType;
export type CustomFieldScope = Contracts.CustomFieldScope;
export type CustomFieldValue = Contracts.CustomFieldValue;

// Trade-in (docs/design/trade-in.md)
export type TradeInQuestion = Contracts.TradeInQuestionResponse;
export type TradeInAnswer = TradeInQuestion['answers'][number];
export type TradeInEntityRef = Contracts.TradeInEntityRef;
export type TradeInBasePrice = Contracts.TradeInBasePriceResponse;
export type TradeInDevice = Contracts.TradeInDevice;
export type TradeInPageTemplates = Contracts.TradeInPageTemplatesResponse;
export type TradeInPage = Contracts.TradeInPageResponse;
export type SaveTradeInPageTemplatesData = z.input<typeof Contracts.SaveTradeInPageTemplatesSchema>;
export type SaveTradeInPageTextData = z.input<typeof Contracts.SaveTradeInPageTextSchema>;
export type TradeInRequestListItem = Contracts.TradeInRequestListItem;
export type TradeInRequest = Contracts.TradeInRequestResponse;
export type TradeInReturnMethod = Contracts.TradeInReturnMethod;
export type TradeInRequestStatus = Contracts.TradeInRequestStatus;
export type TradeInPayoutMethod = Contracts.TradeInPayoutMethod;
export type UpdateTradeInRequestData = z.input<typeof Contracts.UpdateTradeInRequestSchema>;
export type EmailListQuery = z.input<typeof Contracts.EmailListQuerySchema>;
export type EmailMessage = Contracts.EmailMessage;
export type EmailKind = Contracts.EmailKind;
export type EmailTemplate = Contracts.EmailTemplate;
export type EmailPreview = Contracts.EmailPreview;
export type SaveEmailTemplateData = z.input<typeof Contracts.SaveEmailTemplateSchema>;
export type CreateTradeInQuestionData = z.input<typeof Contracts.CreateTradeInQuestionSchema>;
export type UpdateTradeInQuestionData = z.input<typeof Contracts.UpdateTradeInQuestionSchema>;
export type SaveTradeInPricesData = z.input<typeof Contracts.SaveTradeInPricesSchema>;
export type TradeInPriceImportRow = z.input<typeof Contracts.TradeInPriceImportRowSchema>;
export type CustomFieldValues = Contracts.CustomFieldValues;
export type CustomFieldChanges = Contracts.CustomFieldChanges;
export type CreateCustomFieldData = z.input<typeof Contracts.CreateCustomFieldSchema>;
export type UpdateCustomFieldData = z.input<typeof Contracts.UpdateCustomFieldSchema>;

// ==================== Entity Attribute Types ====================

export type AttributeDataType = (typeof Contracts.AttributeDataTypeValues)[number];

export type EntityAttribute = Contracts.EntityAttributeResponse;

export type CreateEntityAttributeData = z.input<typeof Contracts.CreateEntityAttributeSchema>;
export type AttributeImportRow = z.input<typeof Contracts.AttributeImportRowSchema>;
export type AttributeImportResult = Contracts.AttributeImportResult;

export type UpdateEntityAttributeData = z.input<typeof Contracts.UpdateEntityAttributeSchema>;

// ==================== Attribute Value Types ====================

export type AttributeValue = Contracts.AttributeValueResponse;

export type CreateAttributeValueData = z.input<typeof Contracts.CreateAttributeValueSchema>;

export type UpdateAttributeValueData = z.input<typeof Contracts.UpdateAttributeValueSchema>;

// ==================== Entity Attribute Value Types ====================

export type EntityAttributeValue = Contracts.EntityAttributeValueResponse;

// ==================== Integration Types ====================

// Integration Provider types
// Providers the backend has adapters for (ProviderRegistry)
export type IntegrationProvider = Contracts.Provider;

// External Connection types
export type ExternalConnection = Contracts.ExternalConnectionResponse;

export type CreateExternalConnectionData = z.input<typeof Contracts.CreateExternalConnectionSchema>;

export type UpdateExternalConnectionData = z.input<typeof Contracts.UpdateExternalConnectionSchema>;

// Sync Resource types
export type SyncStatus = (typeof Contracts.SYNC_RESOURCE_STATUSES)[number];

export type SyncResource = Contracts.SyncResourceResponse;

// List rows carry the synced entity/node/service name
export type SyncResourceListItem = Contracts.SyncResourceListItem;

// Query params are coerced from strings, so the parsed (output) type is what callers build
export type SyncResourcePageQuery = Partial<Contracts.SyncResourceQuery>;

export type PageMeta = Contracts.PageMeta;

// Signups waiting for approval (super admins)
export type SignupReview = Contracts.SignupReview;
export type TenantApproval = Contracts.TenantApproval;
export type TenantFeature = Contracts.TenantFeature;
export type SignupReviewPageQuery = Partial<Contracts.SignupReviewQuery>;

// The owner area's Shops screen (super admins)
export type OwnerShop = Contracts.OwnerShop;
export type OwnerShopsPageQuery = Partial<Contracts.OwnerShopsQuery>;
export type OwnerBilling = Contracts.OwnerBilling;
export type PriceMoves = Contracts.PriceMoves;
export type OwnerPayingShop = Contracts.OwnerPayingShop;
export type OwnerPayingPageQuery = Partial<Contracts.OwnerPayingQuery>;

// The owner area's Demos screen (super admins; docs/design/go-to-market.md → M3)
export type Demo = Contracts.Demo;
export type CreatedDemo = Contracts.CreatedDemo;
export type DemoSiteRead = Contracts.DemoSiteRead;
export type CreateDemoData = z.input<typeof Contracts.CreateDemoSchema>;
export type HandOverDemoData = z.input<typeof Contracts.HandOverDemoSchema>;
// A demo's link (go-to-market.md → M3b): the operator's card and the prospect's page
export type DemoLinkState = Contracts.DemoLinkState;
export type DemoLinkPage = Contracts.DemoLinkPage;
export type DemoSuggestionsData = z.input<typeof Contracts.DemoSuggestionsSchema>;
export type DemoLinkAskData = z.input<typeof Contracts.DemoLinkAskSchema>;
export type DemoInterestData = z.input<typeof Contracts.DemoInterestSchema>;
export type ShopPlan = Contracts.ShopPlan;
export type ShopDeal = Contracts.ShopDeal;

// Plans and billing settings (owner area, docs/design/billing.md § 2)
export type OfferedPlan = Contracts.OfferedPlan;
export type OwnerPlan = Contracts.OwnerPlan;
export type PlanPrice = Contracts.PlanPrice;
export type PlanPriceInput = z.input<typeof Contracts.PlanPriceInputSchema>;
export type SavePlanData = z.input<typeof Contracts.SavePlanSchema>;
export type SetShopPlanData = z.input<typeof Contracts.SetShopPlanSchema>;
export type CreatePlanData = z.input<typeof Contracts.CreatePlanSchema>;
export type BillingSettings = Contracts.BillingSettings;
export type SaveBillingSettingsData = z.input<typeof Contracts.SaveBillingSettingsSchema>;
export type RetentionSettings = Contracts.RetentionSettings;
export type SaveRetentionSettingsData = z.input<typeof Contracts.SaveRetentionSettingsSchema>;
export type OperatorProfile = Contracts.OperatorProfile;
export type SaveOperatorProfileData = z.input<typeof Contracts.SaveOperatorProfileSchema>;
export type UpcomingShopDeletion = Contracts.UpcomingShopDeletion;
export type PaymentsMode = Contracts.PaymentsMode;
// Settings → Billing (docs/design/billing.md § 7)
export type ShopBilling = Contracts.ShopBilling;
export type StartCheckoutData = z.input<typeof Contracts.StartCheckoutSchema>;
export type ChangePaidPlanData = z.input<typeof Contracts.ChangePaidPlanSchema>;
export type BillingCurrency = Contracts.BillingCurrency;
export type SubscriptionState = Contracts.SubscriptionState;
export type BillingInterval = Contracts.BillingInterval;

export type CreateSyncResourceData = z.input<typeof Contracts.CreateSyncResourceSchema>;

export type UpdateSyncResourceData = z.input<typeof Contracts.UpdateSyncResourceSchema>;

// Sync Job types
export type SyncJobStatus = (typeof Contracts.SYNC_JOB_STATUSES)[number];

export type SyncJob = Contracts.SyncJobResponse;
export type SyncJobPageQuery = Partial<Contracts.SyncJobQuery>;

export type CreateSyncJobData = z.input<typeof Contracts.CreateSyncJobSchema>;

export type UpdateSyncJobData = z.input<typeof Contracts.UpdateSyncJobSchema>;

// Transformer types for field mappings
// Keys are provider-defined; GET /integrations/providers/:provider/transformers lists them
export type FieldTransformer = string;

// Field Mapping types
export type FieldMapping = Contracts.FieldMappingResponse;

export type CreateFieldMappingData = z.input<typeof Contracts.CreateFieldMappingSchema>;

export type UpdateFieldMappingData = z.input<typeof Contracts.UpdateFieldMappingSchema>;

// Mapping Set types
export type MappingSet = Contracts.MappingSetResponse;

export type CreateMappingSetData = z.input<typeof Contracts.CreateMappingSetSchema>;
export type MappingPreviewData = z.input<typeof Contracts.MappingPreviewSchema>;

export type UpdateMappingSetData = z.input<typeof Contracts.UpdateMappingSetSchema>;

// Integration Log types
export type LogLevel = (typeof Contracts.LOG_LEVELS)[number];

export type IntegrationLog = Contracts.IntegrationLogResponse;
export type IntegrationLogPageQuery = Partial<Contracts.IntegrationLogQuery>;

export type CreateIntegrationLogData = z.input<typeof Contracts.CreateIntegrationLogSchema>;

// Sync Target Config types
export type SyncTargetConfig = Contracts.SyncTargetConfigResponse;

export type CreateSyncTargetConfigData = z.input<typeof Contracts.CreateSyncTargetConfigSchema>;

export type UpdateSyncTargetConfigData = z.input<typeof Contracts.UpdateSyncTargetConfigSchema>;

// ==================== Shopify-Specific Types ====================

export type ShopifySalesChannel = Contracts.ShopifySalesChannel;

export type ShopifyConfig = Contracts.ShopifyConfig;

export type ShopifyConfigUpdate = z.input<typeof Contracts.ShopifyConfigBodySchema>;

export type ShopifyPublishResult = Contracts.ShopifyPublishResult;

export type ShopifyBulkPublishResult = Contracts.ShopifyBulkPublishResult;

export type ShopifyCollectionPublicationStatus = Contracts.CollectionPublicationStatus;

export type ShopifyMenuItem = Contracts.ShopifyMenuItem;

export type ShopifyMenu = Contracts.ShopifyMenu;

export type MenuSyncPreview = Contracts.MenuSyncPreview;

export type ShopifyProductCount = Contracts.ShopifyProductCount;
export type ShopifyProductCountQuery = Contracts.ShopifyProductCountQuery;

export type UpdateProfileData = z.input<typeof Contracts.UpdateProfileSchema>;
export type GenerateServicesData = z.input<typeof Contracts.GenerateServiceRequestSchema>;
export type RenameServicesData = z.input<typeof Contracts.RenameServicesSchema>;
export type RenameServicesPreview = Contracts.RenameServicesPreview;
export type RenameServicesResult = Contracts.RenameServicesResult;

// The shop's chatbot (docs/design/chatbot.md)
export type ChatSettings = Contracts.ChatSettingsResponse;
export type SaveChatSettingsData = z.input<typeof Contracts.SaveChatSettingsSchema>;
export type ChatLookData = z.input<typeof Contracts.ChatLookSchema>;
export type ChatKey = Contracts.ChatKeyResponse;
export type ChatQuestion = Contracts.ChatQuestionResponse;
export type SaveChatQuestionData = z.input<typeof Contracts.SaveChatQuestionSchema>;
export type ChatSimpleService = Contracts.ChatSimpleServiceResponse;
export type SaveChatSimpleServiceData = z.input<typeof Contracts.SaveChatSimpleServiceSchema>;
export type ImportChatSimpleServicesData = z.input<typeof Contracts.ImportChatSimpleServicesSchema>;
export type ChatSimpleServiceImportResult = Contracts.ChatSimpleServiceImportResult;
export type ChatPriceList = Contracts.ChatPriceListResponse;
export type ChatPriceListProblem = Contracts.ChatPriceListProblem;
export type ChatWebPage = Contracts.ChatWebPageResponse;
export type ChatWebPagesAdded = Contracts.ChatWebPagesAddedResponse;
export type ChatKnowledgeSummary = Contracts.ChatKnowledgeSummaryResponse;
export type ChatUsage = Contracts.ChatUsageResponse;
export type ChatReply = Contracts.ChatReplyResponse;
export type ChatTryMessageData = z.input<typeof Contracts.ChatTryMessageSchema>;
export type ChatLeadStatus = Contracts.ChatLeadStatus;
export type ChatLeadListItem = Contracts.ChatLeadListItem;
export type ChatLead = Contracts.ChatLeadResponse;
export type UpdateChatLeadData = z.input<typeof Contracts.UpdateChatLeadSchema>;
export type ConfirmChatBookingData = z.input<typeof Contracts.ConfirmChatBookingSchema>;
export type ChatConversationMessage = Contracts.ChatConversationMessage;
export type ChatConversationFilter = Contracts.ChatConversationFilter;
export type ChatConversationListItem = Contracts.ChatConversationListItem;
export type ChatConversation = Contracts.ChatConversationResponse;
export type ChatUnansweredGroup = Contracts.ChatUnansweredGroup;
export type ChatUnanswered = Contracts.ChatUnansweredResponse;
export type ChatMonthStatistics = Contracts.ChatMonthStatistics;
export type ChatStatistics = Contracts.ChatStatisticsResponse;
