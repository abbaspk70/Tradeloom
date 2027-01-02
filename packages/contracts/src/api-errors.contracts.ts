// The API's error codes (docs/design/languages.md, step 4). An error a screen shows carries
// a code and its values beside the English message: the dashboard shows the code's text in
// the reader's language (tradeloom-frontend messages, `apiErrors.<code>`), other clients
// (the content agent's connector, scripts) read the English message. A new error a moved
// screen can show gets a code here and a text in every language file (a frontend test
// checks every code has one, with the same values).
//
// The English text: `{name}` is replaced by the value of that name.

export const API_ERRORS = {
  // Generic: the services' filter
  alreadyExists: 'A record with these values already exists',
  notFound: 'Record not found',
  serverError: 'Internal server error',

  // The gateway's checks
  noToken: 'No authentication token provided',
  invalidToken: 'Invalid or expired token',
  authFailed: 'Authentication failed',
  tenantMismatch: 'Tenant header does not match the authenticated user',
  forbiddenRole: 'Insufficient permissions',
  planLacksFeature: "Your shop's plan does not include {feature}",
  apiTokenNotAccepted: 'This endpoint does not accept API tokens',
  apiTokenInvalid: 'Invalid, expired or revoked API token',
  apiTokenScope: 'API token lacks scope: {scopes}',
  tenantInactive: 'Tenant is inactive',
  invalidTenant: 'Invalid tenant',
  tenantNotAllowed: 'Access to this tenant is not allowed',

  // Sign-in, signup and the person's account
  emailTaken: 'User with this email already exists',
  slugTaken: "Company slug '{slug}' already taken",
  planNotOffered: "The plan '{plan}' cannot be chosen",
  invalidCredentials: 'Invalid credentials',
  accountDeactivated: 'User account is deactivated',
  invalidRefreshToken: 'Invalid refresh token',
  refreshTokenExpired: 'Refresh token expired',
  userNotFound: 'User not found',
  resetTokenInvalid: 'Invalid or expired reset token',
  resetTokenUsed: 'Reset token has already been used',
  resetTokenExpired: 'Reset token has expired',
  emailInUse: 'Email is already in use',
  wrongCurrentPassword: 'Current password is incorrect',
  signupPending:
    'Your account is waiting for approval. You get an email once it is approved.',
  confirmEmailFirst:
    'Confirm your email first: your shop opens with the link we emailed you.',
  signupRejected: 'Your signup was not approved.',
  shopDeactivated: 'This shop is deactivated.',
  shopGone: 'This shop no longer exists.',
  linkUsedOrExpired: 'This link is used or expired.',
  platformOwnerNotDeletable:
    "The platform owner's account cannot be deleted here",
  ownerGoesWithShop:
    "The owner's account goes with the shop: end the plan in Settings → Billing, or write to Tradeloom",
  wrongPassword: 'The password is not right',
  apiTokenLimit: 'At most {max} active API tokens; revoke one first',
  apiTokenNotFound: 'API token not found or already revoked',

  // Demo shops (the owner area)
  demoLimit: 'At most {max} demos at once; delete one first',
  demoPlanMissing:
    'The Demo plan is missing; add a plan with the key demo on the Plans screen',
  demoNotFound: 'Demo not found',
  // The demo link's page (go-to-market.md → M3b): switched off, replaced, or the demo is gone
  demoLinkNotFound: 'This demo link no longer works',
  demoInterestLimit: 'Too many requests for this demo',
  planNotOfferedForHandOver:
    'Hand over with a plan new shops can choose (offered on the Plans screen)',

  // Team
  hasAccount: 'This email already has a Tradeloom account',
  alreadyInvited: 'This email is already invited; use Send again',
  inviteJustSent:
    'The invitation was just sent; wait a minute before sending it again',
  inviteNotFound: 'Invitation not found',
  inviteInvalid: 'This invitation is no longer valid',
  inviteExpired: 'This invitation has expired; ask the shop for a new one',
  ownerAlwaysAdmin: 'The owner is always an admin',
  ownerNotRemovable: 'The owner cannot be removed',
  cannotRemoveYourself: 'You cannot remove yourself; ask another admin',
  memberNotFound: 'Member not found',

  // Billing (Settings → Billing)
  paymentsNotOpen: 'Payments are not open yet',
  packNeedsChatPlan:
    'Extra messages need a running plan that includes the chat',
  shopWaitingApproval: 'The shop is waiting for approval',
  alreadyPays: 'The shop already pays: use Change plan',
  notPaidYet: 'The shop has not paid yet',
  notPayingYet: 'The shop does not pay yet: choose a plan',
  alreadyHasPlan: 'The shop already has this plan',
  cardDeclined:
    'The card was declined, so the plan was not changed. Update the card in Manage billing and try again',
  planCannotBeChosen: "Plan '{plan}' cannot be chosen",
  noPriceInCurrency: 'The plan has no {interval}ly price in {currency}',

  // Settings
  locationNotFound: 'Location not found',
  unknownPlaceholders: 'Unknown placeholders: {names}',
  emailNotFound: 'Email not found',
  onlyFailedResend: 'Only a failed email can be sent again',
  emailTooOld:
    'This email is too old to send again (failed emails are kept {days} days)',
  imageUploadsNotSetUp:
    'Image uploads are not set up (no Cloudinary account configured)',
  imageStorageNotSetUp: 'Image storage is not set up',

  // Chat
  chatKeyLimit: 'At most {max} keys work at once: revoke one first',
  chatKeyNotFound: 'Chat key not found',
  conversationNotFound: 'Conversation not found',
  leadNotFound: 'Lead not found',
  leadHasNoEmail: 'This lead has no email address: tell the visitor by phone',
  unknownLocation: 'Unknown location',
  chatServiceLimit: 'At most {max} services: remove one first',
  chatServiceNotFound: 'Service not found',
  chatServiceTwiceInFile: '“{name}” is in the file more than once',
  chatServiceLimitImport:
    'At most {max} services: you have {existing} and the file adds {adding}',
  priceListNotAllowed:
    '{origin} is not one of your website addresses (Chat → Settings) and not a Google Sheet',
  priceListSheetNotPublished:
    'Publish the sheet as CSV first: in Google Sheets, File → Share → Publish to web, choose CSV, and use the address it gives',
  priceListNotFound: 'No price list link is saved',
  sitemapEmpty: 'The sitemap lists no pages',
  sitemapUnreadable: 'The sitemap: {error}',
  webPageNotFound: 'Page not found',
  chatQuestionLimit: 'At most {max} questions: remove one first',
  chatQuestionNotFound: 'Question not found',
  planLacksChat: "The shop's plan does not include chat",
  assistantUnavailable: 'The assistant cannot answer right now',
  tooManyMessages: 'Too many messages; wait a moment',

  // The catalogue's deletes (every screen)
  deleteInUse:
    'This {lookup} is used by {count} {by}. Move them to another {lookup} first.',
  deleteNeedsCascade: '{description}. Delete with cascade=true to confirm.',

  // Entities
  entityNotFound: 'Entity not found',
  parentEntityNotFound: 'Parent entity not found',
  entityTypeNotFound: 'Entity type not found',
  entitySlugTaken: "Entity with slug '{slug}' already exists",
  entityIntoItself:
    'An entity cannot be moved under itself or one of its descendants',
  entityVariantNotFound: 'Entity variant not found',
  entityVariantSlugTaken: "Entity variant with slug '{slug}' already exists",
  variantLinkNotFound: 'Link not found',
  entityTypeKeyTaken: "Entity type with key '{key}' already exists",
  attributeNotFound: 'Attribute not found',
  attributeKeyTaken: "Attribute with key '{key}' already exists",
  attributeValueNotFound: 'Attribute value not found',
  attributeValueTaken: "Value '{value}' already exists for this attribute",
  attributeTradeInPrices:
    '"{name}" is the trade-in attribute and its values have {count} trade-in prices. Remove them first.',
  attributeSeveralValues:
    '{count} entities have several values of "{name}" (e.g. {examples}). Leave one value on each first.',
  attributeOneValue: '"{name}" takes one value per entity (given: {values})',
  valueAlreadyAssigned:
    'This attribute value is already assigned to this entity',
  valueNotAssigned: 'This attribute value is not assigned to this entity',

  // Pages
  nodeNotFound: 'Node not found',
  parentNodeNotFound: 'Parent node not found',
  nodeGroupNotFound: 'NodeGroup not found',
  nodeTypeNotFound: 'NodeType not found',
  nodeSlugTaken: "Node with slug '{slug}' already exists",
  nodeIntoItself:
    'A node cannot be moved under itself or one of its descendants',
  nodeTypeKeyTaken: "Node type with key '{key}' already exists",

  // Services
  serviceNotFound: 'Service not found',
  serviceTemplateNotFound: 'Service template not found',
  serviceSlugTaken: 'Service with slug "{slug}" already exists',
  optionNotOfType: 'The option does not belong to the service type',
  chooseOption: 'Choose an option: {options}',
  variantNotOfEntity: 'The entity variant is not linked to the entity',
  serviceCombinationTaken:
    '"{name}" already exists for this entity, type, option and variant',
  campaignEndBeforeStart: 'The campaign must end after it starts',
  campaignNotBelowPrice:
    'The campaign price ({campaign}) must be below the price ({price})',
  generateEntitiesNotFound: 'One or more entities not found',
  generateTypesNotFound: 'One or more templates not found',
  optionInUse:
    '{names}: still used by {count} service(s). Move them to another option first.',
  optionsNeedNames: 'With more than one option, every option needs a name',
  optionNotFound: 'Option {id} not found',
  optionKeyFixed: 'The key of "{name}" is fixed: {key}',
  optionKeepsName: '"{name}" keeps a name once it has one',
  customFieldNotFound: 'Custom field not found',
  customFieldInUse:
    'Also clears its value on {types} repair types and {services} repairs. Delete with cascade=true to confirm.',

  // Drafts (change sets of pages, services, entities and trade-in)
  changeSetNotFound: 'Change set not found',
  draftNotFound: 'Draft not found',
  draftStaysSameRecord: 'An edited draft stays a change of the same record',
  draftOnlyPageChange:
    'Only a page change can be edited, and it stays a change of the same page',
  changeSetNotPending: 'The change set is {status}; start a new one',
  changeSetChangedSince:
    'Drafts were added to or replaced in this change set after you opened it; look at it again',
  changeSetDecided: 'The change set is {status}',
  pricesNotAllowed:
    'This connection may not change prices: {drafts}. Leave the price fields out, or ask the person to connect again with price changes allowed.',

  // Trade-in
  tradeInQuestionNotFound: 'Trade-in question not found',
  tradeInQuestionKeyTaken:
    'A trade-in question with key "{key}" already exists',
  tradeInAnswersNotOnQuestion: 'Answers not on this question: {answers}',
  tradeInPricedSizes:
    'The device has trade-in prices for {sizes}. Remove those prices (Trade-in → Base prices) before unassigning those values.',
  tradeInRequestNotFound: 'Trade-in request not found',
  tradeInDeviceNotInRequest: 'Device {id} is not part of this request',
  tradeInNoEmail:
    'The customer cannot be notified: the request has no e-mail address',
  tradeInFinalPricesMissing:
    'Enter a final price for every device before notifying the customer',
  tradeInReturnMethodMissing:
    'Choose how the device goes back (by post or collected in the shop) before notifying the customer',

  // Store connections and syncs
  connectionNotFound: 'External connection not found',
  connectionExists:
    "External connection for provider '{provider}' already exists",
  shopDomainInvalid:
    'shop_domain must be your store domain, e.g. my-store.myshopify.com',
  connectionCredentialsMissing:
    'Fill in an access token, or a client ID and client secret',
  connectionSwitchedOff:
    'The {provider} connection is switched off. Switch it on under Integrations → Connections to use the store.',
  noActiveShopifyConnection: 'No active Shopify connection found',
  syncJobNotFound: 'Sync job not found',
  syncResourceNotFound: 'Sync resource not found',
  syncResourceNotSynced: 'Sync resource not found or not synced',
  queueNotFound: 'Queue {queue} not found',
  queueJobNotFound: 'Job {id} not found in queue {queue}',
  unsyncFilesByHand:
    'Shopify files cannot be deleted via API. Please delete the file manually in Shopify admin, then unsync with "Delete from provider" unchecked.',
  unsyncNotSupported:
    'Delete not supported for Shopify {target}. Try unchecking "Delete from provider" to clear the sync record only.',
  unsyncProviderNotSupported:
    'Provider {provider} not supported for unsync. Try unchecking "Delete from provider" to clear the sync record only.',

  // Field mappings and target settings
  mappingSetNotFound: 'Mapping set not found',
  fieldMappingNotFound: 'Field mapping not found',
  syncTargetConfigNotFound: 'Sync target config not found',

  // Collection rules
  collectionRulesNotFound: 'Collection rule set template not found',
  collectionOverrideNotFound: 'Collection rule override not found',
} as const;

export type ApiErrorCode = keyof typeof API_ERRORS;
export type ApiErrorValues = Record<string, string | number>;

/** An error's body as services throw it and the API answers it, beside the HTTP status */
export interface ApiErrorBody {
  message: string;
  code: ApiErrorCode;
  values?: ApiErrorValues;
}

/** The English text of a code with its values */
export function apiErrorMessage(
  code: ApiErrorCode,
  values: ApiErrorValues = {},
): string {
  return API_ERRORS[code].replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in values ? String(values[name]) : whole,
  );
}

/**
 * The body to throw: `throw new NotFoundException(apiError('leadNotFound'))`. The English
 * message is filled in for clients that do not read codes
 */
export function apiError(
  code: ApiErrorCode,
  values?: ApiErrorValues,
): ApiErrorBody {
  return {
    message: apiErrorMessage(code, values),
    code,
    ...(values && { values }),
  };
}

/** Whether a value is an error code this API knows (the frontend reading a response) */
export const isApiErrorCode = (value: unknown): value is ApiErrorCode =>
  typeof value === 'string' &&
  Object.prototype.hasOwnProperty.call(API_ERRORS, value);
