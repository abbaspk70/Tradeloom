import { MODULE_METADATA } from '@nestjs/common/constants';
import { AppModule } from './app.module';
import { REQUIRED_FEATURE_KEY } from './decorators/requires-feature.decorator';

// Every gateway controller either belongs to a feature of the shop's plan
// (`@RequiresFeature`, docs/design/chatbot.md § 1) or is listed here as part of every
// plan. A new controller must choose: this test fails until it does.
const EVERY_PLAN = new Set([
  'ApiTokenController',
  'AuthController',
  'BusinessProfileController',
  'EmailController',
  'EmailTemplateController',
  'HealthController',
  'ImageController',
  'OAuthController',
  'ShopLocationController',
  'SignupReviewController',
  // The owner area: super admins only (docs/design/billing.md § 1)
  'OwnerController',
  'OwnerDemosController',
  // Public, the signup page's plans and Tradeloom's company details
  'PlanController',
  'CompanyController',
  'ClientErrorsController',
  // Settings → Billing: a shop whose subscription ended must still be able to pay
  'BillingController',
  // Public, Stripe's webhooks (signature checked by billing-service)
  'StripeWebhookController',
  'TeamController',
  'TenantController',
  // Public, the chat widget on shops' websites; chat-service checks the plan (`chat`)
  'ChatWidgetController',
  // Public, a demo's page (go-to-market.md → M3b); chat-service answers only demos
  'DemoLinkController',
  // Public, called by the store's trade-in form through Shopify's app proxy
  'TradeInProxyController',
]);

describe('gateway controllers and plan features', () => {
  const controllers = Reflect.getMetadata(
    MODULE_METADATA.CONTROLLERS,
    AppModule,
  ) as Array<{ name: string }>;

  it.each(controllers.map((controller) => [controller.name, controller]))(
    '%s has a feature or is part of every plan',
    (name, controller) => {
      const feature: unknown = Reflect.getMetadata(
        REQUIRED_FEATURE_KEY,
        controller,
      );
      expect(Boolean(feature) !== EVERY_PLAN.has(name)).toBe(true);
    },
  );

  it('lists no controller that no longer exists', () => {
    const names = new Set(controllers.map((controller) => controller.name));
    expect([...EVERY_PLAN].filter((name) => !names.has(name))).toEqual([]);
  });
});
