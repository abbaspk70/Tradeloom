export const SERVICES = {
  AUTH: 'AUTH_SERVICE',
  TENANT: 'TENANT_SERVICE',
  ENTITY: 'ENTITY_SERVICE',
  NODE: 'NODE_SERVICE',
  IMAGE: 'IMAGE_SERVICE',
  SERVICE: 'SERVICE_SERVICE',
  INTEGRATION: 'INTEGRATION_SERVICE',
  NOTIFICATION: 'NOTIFICATION_SERVICE',
  CHAT: 'CHAT_SERVICE',
  BILLING: 'BILLING_SERVICE',
} as const;

export const MESSAGE_PATTERNS = {
  // Health probe answered by every TCP service
  HEALTH_CHECK: 'health.check',

  // Chat patterns (chat-service, docs/design/chatbot.md)
  CHAT_SETTINGS_GET: 'chat.settings_get',
  CHAT_SETTINGS_SAVE: 'chat.settings_save',
  CHAT_LOOK_SAVE: 'chat.look_save',
  CHAT_KEY_LIST: 'chat.key_list',
  CHAT_KEY_CREATE: 'chat.key_create',
  CHAT_KEY_REVOKE: 'chat.key_revoke',
  CHAT_KNOWLEDGE_SUMMARY: 'chat.knowledge_summary',
  CHAT_KNOWLEDGE_REBUILD: 'chat.knowledge_rebuild',
  CHAT_REPLY: 'chat.reply',
  CHAT_USAGE: 'chat.usage',
  CHAT_STATISTICS: 'chat.statistics',
  CHAT_QUESTION_LIST: 'chat.question_list',
  CHAT_QUESTION_CREATE: 'chat.question_create',
  CHAT_QUESTION_UPDATE: 'chat.question_update',
  CHAT_QUESTION_DELETE: 'chat.question_delete',
  CHAT_SIMPLE_SERVICE_LIST: 'chat.simple_service_list',
  CHAT_SIMPLE_SERVICE_CREATE: 'chat.simple_service_create',
  CHAT_SIMPLE_SERVICE_UPDATE: 'chat.simple_service_update',
  CHAT_SIMPLE_SERVICE_DELETE: 'chat.simple_service_delete',
  CHAT_WEB_PAGE_LIST: 'chat.web_page_list',
  CHAT_WEB_PAGE_ADD: 'chat.web_page_add',
  CHAT_WEB_PAGE_ADD_SITEMAP: 'chat.web_page_add_sitemap',
  CHAT_WEB_PAGE_UPDATE: 'chat.web_page_update',
  CHAT_WEB_PAGE_READ: 'chat.web_page_read',
  CHAT_WEB_PAGE_DELETE: 'chat.web_page_delete',
  CHAT_LEAD_LIST: 'chat.lead_list',
  CHAT_LEAD_GET: 'chat.lead_get',
  CHAT_LEAD_UPDATE: 'chat.lead_update',
  CHAT_CONVERSATION_LIST: 'chat.conversation_list',
  CHAT_CONVERSATION_GET: 'chat.conversation_get',
  CHAT_CONVERSATION_DELETE: 'chat.conversation_delete',
  CHAT_UNANSWERED: 'chat.unanswered',
  CHAT_WIDGET_CONFIG: 'chat.widget_config',
  CHAT_WIDGET_MESSAGE: 'chat.widget_message',
  CHAT_WIDGET_LEAD: 'chat.widget_lead',
  CHAT_WIDGET_FEEDBACK: 'chat.widget_feedback',

  // Email patterns (notification-service)
  EMAIL_LIST_FOR: 'email.list_for',
  EMAIL_RETRY: 'email.retry',
  EMAIL_TEMPLATE_LIST: 'email.template_list',
  EMAIL_TEMPLATE_SAVE: 'email.template_save',
  EMAIL_TEMPLATE_RESET: 'email.template_reset',
  EMAIL_TEMPLATE_PREVIEW: 'email.template_preview',

  // Auth patterns
  AUTH_LOGIN: 'auth.login',
  AUTH_SIGNUP: 'auth.signup', // Combined tenant + user signup
  AUTH_VALIDATE_TOKEN: 'auth.validate_token',
  AUTH_REFRESH_TOKEN: 'auth.refresh_token',
  AUTH_GET_USER: 'auth.get_user',
  AUTH_FORGOT_PASSWORD: 'auth.forgot_password',
  AUTH_RESET_PASSWORD: 'auth.reset_password',
  AUTH_UPDATE_PROFILE: 'auth.update_profile',
  AUTH_CHANGE_PASSWORD: 'auth.change_password',
  AUTH_VALIDATE_API_TOKEN: 'auth.validate_api_token',
  AUTH_API_TOKEN_CREATE: 'auth.api_token.create',
  AUTH_API_TOKEN_FIND_ALL: 'auth.api_token.find_all',
  AUTH_API_TOKEN_REVOKE: 'auth.api_token.revoke',
  AUTH_API_TOKEN_FIND_OWN: 'auth.api_token.find_own',
  AUTH_API_TOKEN_REVOKE_OWN: 'auth.api_token.revoke_own',
  TEAM_LIST: 'auth.team.list',
  TEAM_INVITE: 'auth.team.invite',
  TEAM_INVITE_RESEND: 'auth.team.invite_resend',
  TEAM_INVITE_CANCEL: 'auth.team.invite_cancel',
  TEAM_INVITE_INFO: 'auth.team.invite_info',
  TEAM_INVITE_ACCEPT: 'auth.team.invite_accept',
  TEAM_MEMBER_ROLE: 'auth.team.member_role',
  TEAM_MEMBER_REMOVE: 'auth.team.member_remove',
  // Signups waiting for Tradeloom's operator (docs/design/signup-approval.md)
  SIGNUP_REVIEW_LIST: 'auth.signup_review.list',
  SIGNUP_REVIEW_APPROVE: 'auth.signup_review.approve',
  SIGNUP_REVIEW_REJECT: 'auth.signup_review.reject',
  // Billing (billing-service, docs/design/billing.md). The public plan list; the rest is
  // the owner area (§ 1): super admins only, across every shop
  PLAN_LIST_OFFERED: 'billing.plan.list_offered',
  PLAN_LIST: 'billing.plan.list',
  PLAN_CREATE: 'billing.plan.create',
  PLAN_UPDATE: 'billing.plan.update',
  PLAN_DELETE: 'billing.plan.delete',
  PLAN_SET_PRICES: 'billing.plan.set_prices',
  PLAN_REORDER: 'billing.plan.reorder',
  BILLING_SETTINGS_GET: 'billing.settings.get',
  BILLING_SETTINGS_SAVE: 'billing.settings.save',
  OWNER_SHOP_LIST: 'billing.owner.shop_list',
  OWNER_SHOP_SET_PLAN: 'billing.owner.shop_set_plan',
  OAUTH_CLIENT_REGISTER: 'auth.oauth.client_register',
  OAUTH_CLIENT_GET: 'auth.oauth.client_get',
  OAUTH_AUTHORIZE: 'auth.oauth.authorize',
  OAUTH_TOKEN: 'auth.oauth.token',
  OAUTH_REVOKE: 'auth.oauth.revoke',
  OAUTH_TOKEN_INFO: 'auth.oauth.token_info',

  // Tenant patterns
  TENANT_CREATE: 'tenant.create',
  TENANT_FIND_ALL: 'tenant.find_all',
  TENANT_FIND_ONE: 'tenant.find_one',
  TENANT_FIND_BY_SLUG: 'tenant.find_by_slug',
  TENANT_UPDATE: 'tenant.update',
  TENANT_DELETE: 'tenant.delete',
  BUSINESS_PROFILE_GET: 'business_profile.get',
  BUSINESS_PROFILE_SAVE: 'business_profile.save',
  SHOP_LOCATION_FIND_ALL: 'shop_location.find_all',
  SHOP_LOCATION_FIND_ONE: 'shop_location.find_one',
  SHOP_LOCATION_CREATE: 'shop_location.create',
  SHOP_LOCATION_UPDATE: 'shop_location.update',
  SHOP_LOCATION_DELETE: 'shop_location.delete',
  SHOP_LOCATION_REORDER: 'shop_location.reorder',
  CONTENT_GUIDELINES_GET: 'content_guidelines.get',
  CONTENT_GUIDELINES_SAVE: 'content_guidelines.save',

  // Entity patterns
  ENTITY_CREATE: 'entity.create',
  ENTITY_BULK_IMPORT: 'entity.bulk_import',
  ENTITY_FIND_ALL: 'entity.find_all',
  ENTITY_FIND_ONE: 'entity.find_one',
  ENTITY_FIND_TREE: 'entity.find_tree',
  ENTITY_UPDATE: 'entity.update',
  ENTITY_UNUSED_IMAGES: 'entity.unused_images',
  ENTITY_DELETE_UNUSED_IMAGES: 'entity.delete_unused_images',
  ENTITY_UPDATE_IMAGE: 'entity.update_image',
  ENTITY_REORDER: 'entity.reorder',
  ENTITY_DELETE: 'entity.delete',
  ENTITY_DELETE_IMPACT: 'entity.delete_impact',

  // EntityType patterns
  ENTITY_TYPE_CREATE: 'entity_type.create',
  ENTITY_TYPE_FIND_ALL: 'entity_type.find_all',
  ENTITY_TYPE_FIND_ONE: 'entity_type.find_one',
  ENTITY_TYPE_UPDATE: 'entity_type.update',
  ENTITY_TYPE_REORDER: 'entity_type.reorder',
  ENTITY_TYPE_DELETE: 'entity_type.delete',

  // EntityAttribute patterns
  ENTITY_ATTRIBUTE_CREATE: 'entity_attribute.create',
  ENTITY_ATTRIBUTE_FIND_ALL: 'entity_attribute.find_all',
  ENTITY_ATTRIBUTE_FIND_ONE: 'entity_attribute.find_one',
  ENTITY_ATTRIBUTE_UPDATE: 'entity_attribute.update',
  ENTITY_ATTRIBUTE_REORDER: 'entity_attribute.reorder',
  ENTITY_ATTRIBUTE_DELETE: 'entity_attribute.delete',
  ENTITY_ATTRIBUTE_IMPORT: 'entity_attribute.import',

  // AttributeValue patterns
  ATTRIBUTE_VALUE_CREATE: 'attribute_value.create',
  ATTRIBUTE_VALUE_FIND_ALL: 'attribute_value.find_all',
  ATTRIBUTE_VALUE_FIND_ONE: 'attribute_value.find_one',
  ATTRIBUTE_VALUE_UPDATE: 'attribute_value.update',
  ATTRIBUTE_VALUE_REORDER: 'attribute_value.reorder',
  ATTRIBUTE_VALUE_DELETE: 'attribute_value.delete',

  // EntityAttributeValue patterns
  ENTITY_ATTRIBUTE_VALUE_GET: 'entity_attribute_value.get',
  ENTITY_ATTRIBUTE_VALUE_FIND_FOR_ENTITIES:
    'entity_attribute_value.find_for_entities',
  ENTITY_ATTRIBUTE_VALUE_SET: 'entity_attribute_value.set',
  ENTITY_ATTRIBUTE_VALUE_ADD: 'entity_attribute_value.add',
  ENTITY_ATTRIBUTE_VALUE_REMOVE: 'entity_attribute_value.remove',

  // EntityVariant patterns
  ENTITY_VARIANT_CREATE: 'entity_variant.create',
  ENTITY_VARIANT_FIND_ALL: 'entity_variant.find_all',
  ENTITY_VARIANT_FIND_ONE: 'entity_variant.find_one',
  ENTITY_VARIANT_UPDATE: 'entity_variant.update',
  ENTITY_VARIANT_REORDER: 'entity_variant.reorder',
  ENTITY_VARIANT_DELETE: 'entity_variant.delete',
  ENTITY_VARIANT_LINK_ENTITY: 'entity_variant.link_entity',
  ENTITY_VARIANT_UNLINK_ENTITY: 'entity_variant.unlink_entity',
  ENTITY_VARIANT_GET_ENTITIES: 'entity_variant.get_entities',
  ENTITY_GET_VARIANTS: 'entity.get_variants',
  ENTITY_SET_VARIANTS: 'entity.set_variants',

  // NodeGroup patterns
  NODE_GROUP_CREATE: 'node_group.create',
  NODE_GROUP_FIND_ALL: 'node_group.find_all',
  NODE_GROUP_FIND_ONE: 'node_group.find_one',
  NODE_GROUP_UPDATE: 'node_group.update',
  NODE_GROUP_REORDER: 'node_group.reorder',
  NODE_GROUP_DELETE: 'node_group.delete',

  // NodeType patterns
  NODE_TYPE_CREATE: 'node_type.create',
  NODE_TYPE_FIND_ALL: 'node_type.find_all',
  NODE_TYPE_FIND_ONE: 'node_type.find_one',
  NODE_TYPE_UPDATE: 'node_type.update',
  NODE_TYPE_REORDER: 'node_type.reorder',
  NODE_TYPE_DELETE: 'node_type.delete',

  // Node patterns
  NODE_CREATE: 'node.create',
  NODE_FIND_ALL: 'node.find_all',
  NODE_FIND_ONE: 'node.find_one',
  NODE_FIND_TREE: 'node.find_tree',
  // Content drafts (node-service): change sets an API client drafts, an admin approves
  CONTENT_DRAFTS_CREATE: 'content_drafts.create',
  CONTENT_CHANGE_SET_FIND_ALL: 'content_change_set.find_all',
  CONTENT_CHANGE_SET_FIND_ONE: 'content_change_set.find_one',
  CONTENT_CHANGE_SET_APPROVE: 'content_change_set.approve',
  CONTENT_CHANGE_SET_REJECT: 'content_change_set.reject',
  CONTENT_DRAFT_EDIT: 'content_draft.edit',
  SERVICE_DRAFTS_CREATE: 'service_drafts.create',
  SERVICE_CHANGE_SET_FIND_ALL: 'service_change_set.find_all',
  SERVICE_CHANGE_SET_FIND_ONE: 'service_change_set.find_one',
  SERVICE_CHANGE_SET_APPROVE: 'service_change_set.approve',
  SERVICE_CHANGE_SET_REJECT: 'service_change_set.reject',
  SERVICE_DRAFT_EDIT: 'service_draft.edit',
  ENTITY_DRAFTS_CREATE: 'entity_drafts.create',
  ENTITY_CHANGE_SET_FIND_ALL: 'entity_change_set.find_all',
  ENTITY_CHANGE_SET_FIND_ONE: 'entity_change_set.find_one',
  ENTITY_CHANGE_SET_APPROVE: 'entity_change_set.approve',
  ENTITY_CHANGE_SET_REJECT: 'entity_change_set.reject',
  TRADE_IN_DRAFTS_CREATE: 'trade_in_drafts.create',
  TRADE_IN_CHANGE_SET_FIND_ALL: 'trade_in_change_set.find_all',
  TRADE_IN_CHANGE_SET_FIND_ONE: 'trade_in_change_set.find_one',
  TRADE_IN_CHANGE_SET_APPROVE: 'trade_in_change_set.approve',
  TRADE_IN_CHANGE_SET_REJECT: 'trade_in_change_set.reject',
  NODE_UPDATE: 'node.update',
  NODE_UPDATE_IMAGE: 'node.update_image',
  NODE_REORDER: 'node.reorder',
  NODE_DELETE: 'node.delete',
  NODE_DELETE_IMPACT: 'node.delete_impact',
  NODE_BULK_IMPORT: 'node.bulk_import',

  // Image patterns
  IMAGE_UPLOAD_FROM_URL: 'image.upload_from_url',
  IMAGE_BULK_UPLOAD_FROM_URLS: 'image.bulk_upload_from_urls',
  IMAGE_QUEUE_UPLOAD: 'image.queue_upload',
  IMAGE_QUEUE_BULK_UPLOAD: 'image.queue_bulk_upload',
  IMAGE_DELETE: 'image.delete',
  IMAGE_GET_INFO: 'image.get_info',
  IMAGE_SIGN_UPLOAD: 'image.sign_upload',
  IMAGE_COPY_FAILURES: 'image.copy_failures',
  IMAGE_LIST_TENANT: 'image.list_tenant',
  IMAGE_COPY_FAILURE_DISMISS: 'image.copy_failure_dismiss',

  // ServiceTemplate patterns
  SERVICE_TEMPLATE_CREATE: 'service_template.create',
  SERVICE_TEMPLATE_FIND_ALL: 'service_template.find_all',
  SERVICE_TEMPLATE_FIND_ONE: 'service_template.find_one',
  SERVICE_TEMPLATE_UPDATE: 'service_template.update',
  SERVICE_TEMPLATE_REORDER: 'service_template.reorder',
  SERVICE_TEMPLATE_DELETE: 'service_template.delete',
  SERVICE_TEMPLATE_DELETE_IMPACT: 'service_template.delete_impact',
  SERVICE_TEMPLATE_BULK_IMPORT: 'service_template.bulk_import',

  // Custom fields (repair types and repairs)
  CUSTOM_FIELD_CREATE: 'custom_field.create',
  CUSTOM_FIELD_FIND_ALL: 'custom_field.find_all',
  CUSTOM_FIELD_UPDATE: 'custom_field.update',
  CUSTOM_FIELD_REORDER: 'custom_field.reorder',
  CUSTOM_FIELD_USAGE: 'custom_field.usage',
  CUSTOM_FIELD_DELETE: 'custom_field.delete',

  // Trade-in (entity-service; docs/design/trade-in.md)
  TRADE_IN_SETTINGS_GET: 'trade_in.settings_get',
  TRADE_IN_SETTINGS_SAVE: 'trade_in.settings_save',
  TRADE_IN_QUESTION_FIND_ALL: 'trade_in.question_find_all',
  TRADE_IN_QUESTION_CREATE: 'trade_in.question_create',
  TRADE_IN_QUESTION_UPDATE: 'trade_in.question_update',
  TRADE_IN_QUESTION_REORDER: 'trade_in.question_reorder',
  TRADE_IN_QUESTION_DELETE: 'trade_in.question_delete',
  TRADE_IN_PRICE_FIND: 'trade_in.price_find',
  TRADE_IN_PRICE_SAVE: 'trade_in.price_save',
  TRADE_IN_PRICE_IMPORT: 'trade_in.price_import',
  TRADE_IN_DEVICE: 'trade_in.device',
  TRADE_IN_PAGE_TEMPLATES_GET: 'trade_in.page_templates_get',
  TRADE_IN_PAGE_TEMPLATES_SAVE: 'trade_in.page_templates_save',
  TRADE_IN_PAGE_GET: 'trade_in.page_get',
  TRADE_IN_PAGE_SAVE: 'trade_in.page_save',
  TRADE_IN_REQUEST_CREATE: 'trade_in.request_create',
  TRADE_IN_REQUEST_FIND_ALL: 'trade_in.request_find_all',
  TRADE_IN_REQUEST_FIND_ONE: 'trade_in.request_find_one',
  TRADE_IN_REQUEST_UPDATE: 'trade_in.request_update',
  TRADE_IN_REQUEST_DELETE: 'trade_in.request_delete',

  // Service patterns
  SERVICE_CREATE: 'service.create',
  SERVICE_FIND_ALL: 'service.find_all',
  SERVICE_FIND_ONE: 'service.find_one',
  SERVICE_UPDATE: 'service.update',
  SERVICE_DELETE: 'service.delete',
  SERVICE_BULK_IMPORT: 'service.bulk_import',
  SERVICE_BULK_UPDATE: 'service.bulk_update',
  SERVICE_GENERATE: 'service.generate',
  SERVICE_RENAME_PREVIEW: 'service.rename_preview',
  SERVICE_RENAME: 'service.rename',
  SERVICE_COVERAGE: 'service.coverage',
  SERVICE_COVERAGE_ENTITIES: 'service.coverage_entities',

  // ExternalConnection patterns
  EXTERNAL_CONNECTION_CREATE: 'external_connection.create',
  EXTERNAL_CONNECTION_FIND_ALL: 'external_connection.find_all',
  EXTERNAL_CONNECTION_FIND_ONE: 'external_connection.find_one',
  EXTERNAL_CONNECTION_UPDATE: 'external_connection.update',
  EXTERNAL_CONNECTION_DELETE: 'external_connection.delete',

  // SyncResource patterns
  SYNC_RESOURCE_CREATE: 'sync_resource.create',
  SYNC_RESOURCE_FIND_ALL: 'sync_resource.find_all',
  SYNC_RESOURCE_FIND_ONE: 'sync_resource.find_one',
  SYNC_RESOURCE_UPDATE: 'sync_resource.update',
  SYNC_RESOURCE_DELETE: 'sync_resource.delete',

  // SyncJob patterns
  SYNC_JOB_CREATE: 'sync_job.create',
  SYNC_JOB_FIND_ALL: 'sync_job.find_all',
  SYNC_JOB_FIND_ONE: 'sync_job.find_one',
  SYNC_JOB_UPDATE: 'sync_job.update',
  SYNC_JOB_DELETE: 'sync_job.delete',

  // MappingSet patterns
  MAPPING_SET_CREATE: 'mapping_set.create',
  MAPPING_SET_FIND_ALL: 'mapping_set.find_all',
  MAPPING_SET_FIND_ONE: 'mapping_set.find_one',
  MAPPING_SET_UPDATE: 'mapping_set.update',
  MAPPING_SET_DELETE: 'mapping_set.delete',
  MAPPING_SET_PREVIEW: 'mapping_set.preview',

  // FieldMapping patterns
  FIELD_MAPPING_CREATE: 'field_mapping.create',
  FIELD_MAPPING_FIND_ALL: 'field_mapping.find_all',
  FIELD_MAPPING_FIND_ONE: 'field_mapping.find_one',
  FIELD_MAPPING_UPDATE: 'field_mapping.update',
  FIELD_MAPPING_DELETE: 'field_mapping.delete',
  FIELD_MAPPING_REORDER: 'field_mapping.reorder',

  // Provider metadata patterns
  PROVIDER_GET_ALL: 'provider.get_all',
  PROVIDER_GET_TARGET_TYPES: 'provider.get_target_types',
  PROVIDER_GET_TARGET_FIELDS: 'provider.get_target_fields',
  PROVIDER_GET_TRANSFORMERS: 'provider.get_transformers',
  PROVIDER_GET_CREDENTIAL_SCHEMA: 'provider.get_credential_schema',
  PROVIDER_GET_TARGET_SUBTYPES: 'provider.get_target_subtypes',
  PROVIDER_GET_TARGET_SUBTYPE_FIELDS: 'provider.get_target_subtype_fields',

  // Resource type patterns
  RESOURCE_TYPE_GET_ALL: 'resource_type.get_all',
  RESOURCE_TYPE_GET_FIELDS: 'resource_type.get_fields',

  // IntegrationLog patterns
  INTEGRATION_LOG_CREATE: 'integration_log.create',
  INTEGRATION_LOG_FIND_ALL: 'integration_log.find_all',
  INTEGRATION_LOG_DELETE_OLD: 'integration_log.delete_old',

  // Queue monitoring patterns
  QUEUE_GET_ALL_STATS: 'queue.get_all_stats',
  QUEUE_GET_JOBS: 'queue.get_jobs',
  QUEUE_GET_JOB: 'queue.get_job',
  QUEUE_RETRY_JOB: 'queue.retry_job',
  QUEUE_RETRY_ALL_FAILED: 'queue.retry_all_failed',
  QUEUE_REMOVE_JOB: 'queue.remove_job',
  QUEUE_CLEAN: 'queue.clean',
  QUEUE_PAUSE: 'queue.pause',
  QUEUE_RESUME: 'queue.resume',
  QUEUE_GET_DEAD_LETTER_BY_TENANT: 'queue.get_dead_letter_by_tenant',
  QUEUE_REPROCESS_DEAD_LETTER: 'queue.reprocess_dead_letter',

  // SyncTargetConfig patterns
  SYNC_TARGET_CONFIG: {
    FIND_ALL: 'sync_target_config.find_all',
    FIND_ONE: 'sync_target_config.find_one',
    CREATE: 'sync_target_config.create',
    UPDATE: 'sync_target_config.update',
    DELETE: 'sync_target_config.delete',
  },

  // Manual Sync patterns
  MANUAL_SYNC_ENTITY: 'manual_sync.entity',
  MANUAL_SYNC_NODE: 'manual_sync.node',
  MANUAL_SYNC_SERVICE: 'manual_sync.service',
  MANUAL_SYNC_LOCATION: 'manual_sync.location',
  MANUAL_SYNC_TRADE_IN: 'manual_sync.trade_in',
  MANUAL_SYNC_BULK: 'manual_sync.bulk',
  MANUAL_SYNC_ALL_ENTITIES: 'manual_sync.all_entities',
  MANUAL_SYNC_ALL_NODES: 'manual_sync.all_nodes',
  MANUAL_SYNC_ALL_SERVICES: 'manual_sync.all_services',
  MANUAL_SYNC_RETRY_RELATIONSHIPS: 'manual_sync.retry_relationships',
  MANUAL_SYNC_FORCE_REBUILD_RELATIONSHIPS:
    'manual_sync.force_rebuild_relationships',

  // Manual Unsync patterns (remove from external system and clear sync record)
  MANUAL_UNSYNC_ENTITY: 'manual_unsync.entity',
  MANUAL_UNSYNC_NODE: 'manual_unsync.node',
  MANUAL_UNSYNC_SERVICE: 'manual_unsync.service',
  MANUAL_UNSYNC_BULK: 'manual_unsync.bulk',
  MANUAL_UNSYNC_CLEAR_BY_TYPE: 'manual_unsync.clear_by_type',

  // Shopify-specific patterns (provider-specific configuration)
  SHOPIFY_GET_SALES_CHANNELS: 'shopify.get_sales_channels',
  SHOPIFY_GET_CONFIG: 'shopify.get_config',
  SHOPIFY_UPDATE_CONFIG: 'shopify.update_config',
  SHOPIFY_PUBLISH_COLLECTION: 'shopify.publish_collection',
  // A storefront request through the app proxy: its tenant, if Shopify signed it
  SHOPIFY_APP_PROXY_VERIFY: 'shopify.app_proxy_verify',
  SHOPIFY_UNPUBLISH_COLLECTION: 'shopify.unpublish_collection',
  SHOPIFY_BULK_PUBLISH_COLLECTIONS: 'shopify.bulk_publish_collections',
  SHOPIFY_GET_COLLECTION_PUBLICATION_STATUS:
    'shopify.get_collection_publication_status',
  SHOPIFY_GET_MENU: 'shopify.get_menu',
  SHOPIFY_SYNC_MENU: 'shopify.sync_menu',
  SHOPIFY_PREVIEW_MENU: 'shopify.preview_menu',
  SHOPIFY_PRODUCT_COUNT: 'shopify.product_count',
  SHOPIFY_UNUSED_IMAGE_FILES: 'shopify.unused_image_files',
  SHOPIFY_DELETE_UNUSED_IMAGE_FILES: 'shopify.delete_unused_image_files',
  SHOPIFY_TEMPLATE_CHECK: 'shopify.template_check',
  SHOPIFY_THEME_TEMPLATES: 'shopify.theme_templates',

  // CollectionRuleSetTemplate patterns
  COLLECTION_RULE_SET_TEMPLATE: {
    FIND_ALL: 'collection_rule_set_template.find_all',
    FIND_ONE: 'collection_rule_set_template.find_one',
    CREATE: 'collection_rule_set_template.create',
    UPDATE: 'collection_rule_set_template.update',
    DELETE: 'collection_rule_set_template.delete',
  },

  // CollectionRuleOverride patterns
  COLLECTION_RULE_OVERRIDE: {
    FIND_ALL: 'collection_rule_override.find_all',
    FIND_ONE: 'collection_rule_override.find_one',
    CREATE: 'collection_rule_override.create',
    UPDATE: 'collection_rule_override.update',
    DELETE: 'collection_rule_override.delete',
  },
} as const;

export const TENANT_HEADER = 'x-tenant-id';
export const TENANT_SLUG_HEADER = 'x-tenant-slug';

export const JWT_CONSTANTS = {
  ACCESS_TOKEN_EXPIRY: '15m',
  REFRESH_TOKEN_EXPIRY: '7d',
} as const;
