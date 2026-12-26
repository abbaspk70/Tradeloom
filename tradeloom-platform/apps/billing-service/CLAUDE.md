# Billing Service — CLAUDE.md

## Overview

Plans, prices, what each shop has and what it pays. Design: `docs/design/billing.md` (built: B2, plans as data; B3, Stripe in test mode: Checkout, the portal, plan changes, webhooks; trials, failed payments and packs come with B4–B6).

## Port

```
4012 (TCP — internal only; 4011 is the hosted connector)
```

## Boundary

| | |
|---|---|
| **Owns** | `Plan` (key, name, features, monthly chat messages, offered at signup, position, its Stripe product), `PlanPrice` (minor units excl. VAT per currency and interval, its Stripe price; a changed amount is a new current row, the old one stays for those paying it, partial unique index `PlanPrice_current_key`), `BillingSettings` (one row: trial, grace, extra pack, the Stripe portal's configuration), `Subscription` (one per shop: plan, state; what it pays: price, currency, interval, Stripe customer and subscription, period end, cancel at period end), `StripeEvent` (webhook events handled), and **`Tenant.features` and `Tenant.chatMessages`** once the shop exists (approval, Change plan, a plan's edit, Stripe) |
| **Takes in** | Owner requests from the gateway (`/owner/plans`, `/owner/billing-settings`, `/owner/shops`, `PUT /owner/shops/:tenantId/plan`), the public plan list (`GET /plans`, the signup page), and `BillingEvent` jobs on the `billing-events` queue (`BillingEvents.publish`, `@app/shared` `billing/`): `tenant_signed_up` (after the signup commits) and `tenant_approved` (after an approval commits) from auth-service; the shop's billing requests (`/billing`, `/billing/checkout`, `/billing/portal`, `PUT /billing/plan`: its admins, by the payload's `tenantId`); Stripe's webhooks (`POST /api/billing/stripe/webhook`: the raw body and `Stripe-Signature`, checked here) |
| **Reads, never writes** | `Tenant` (name, approval, features for a subscription made late), `User` (owner, people, last sign-in, for the Shops list; the paying admin's email for the Stripe customer, by id and tenant), `BusinessProfile.currency` (SEK pays in SEK, everyone else in EUR), this month's `ChatUsage` (chat-service's, for the Shops list) |
| **Calls** | Stripe's API (`StripeAccount`): products and prices, customers, Checkout, the portal, subscriptions. Never on the request path of anything but Settings → Billing and the webhook |
| **Answers (TCP)** | `PLAN_LIST_OFFERED`, `PLAN_LIST`, `PLAN_CREATE`, `PLAN_UPDATE`, `PLAN_DELETE` (409 while a shop has it), `PLAN_SET_PRICES`, `PLAN_REORDER`, `BILLING_SETTINGS_GET` / `_SAVE`, `OWNER_SHOP_LIST`, `OWNER_SHOP_SET_PLAN` (400 for the operator's own shop or an unknown plan, 404 for an unknown shop, 409 for a shop paying through Stripe), `BILLING_SHOP_GET`, `BILLING_CHECKOUT_START`, `BILLING_PORTAL_OPEN`, `BILLING_PLAN_CHANGE`, `BILLING_STRIPE_WEBHOOK` |
| **Never** | Decides approval (auth-service); counts chat messages (chat-service); writes any other table; is called by another service over TCP (auth-service only queues) |

Signup itself (auth-service) still creates the tenant with the chosen plan's features and messages, read from `Plan` in the same transaction, so a shop has them before its event is handled.

## Stripe (B3)

- **Payments are off without `STRIPE_SECRET_KEY`** (the live server until B7): the service starts, `payments` is `off` on the screens, every Stripe action is a 503. With a key, `STRIPE_WEBHOOK_SECRET` and `APP_URL` are required. `sk_test_`/`rk_test_` keys are test mode (`payments: 'test'`), live keys only on the server. `STRIPE_API_URL` points the SDK at a stub for tests; never set it on the server. The SDK is pinned (`stripe` 23.3.0, API version `2026-11-18.endive`).
- **Stripe products and prices are made when first paid** (`StripeCatalogService.currentPrice`), with idempotency keys (`plan-product-<key>`, `plan-price-<id>`), and saved with `updateMany … stripeXId: null` so two shops at once share one. A renamed plan renames its product. The portal's configuration is made once (card, invoices, customer details, cancel at the period's end; plan changes off, because they are made in Tradeloom).
- **Stripe is the truth for what was paid.** `SubscriptionService.syncFromStripe` writes a Stripe subscription as Stripe has it (a webhook re-reads it, so late or repeated events cannot undo a newer state): plan from the price (`PlanPrice.stripePriceId`), state (`stateFromStripe`), period, and the shop's features (none when `ended`). It is found by `metadata.tenantId` (set at Checkout) and applied only to that shop's own Stripe customer and only as its one running subscription (`decideSync`; a second one is logged `stripe_subscription_second_subscription` for a refund by hand). The webhook's event id goes into `StripeEvent` in the same transaction, so an event is applied once.
- **Checkout** is open in `trialing`, `free` and `ended` (not paying through Stripe); a free shop that pays becomes `active`, so the operator's Change plan is refused for it (409) while it pays. **Change plan** updates the subscription's one item to the new price, `create_prorations`, and syncs Stripe's answer at once. The currency is the subscription's once paid (Stripe fixes it per customer).
- VAT: prices are `tax_behavior: 'exclusive'`; Checkout collects the address and VAT number. Stripe Tax is not switched on (billing.md § 6, still open with the accountant).

## States (B2, B3)

`pending` until approval, then `free` on the plan (every shop was free before billing); `active`, `past_due` and `ended` from Stripe (B3); trials (`trialing`) and the grace days come with B4. Every state but `ended` holds the plan's features and messages (`HOLDING_STATES`, `subscriptions/plan-grants.ts`). A subscription missing when an event or Change plan arrives (a lost event) is made from the plan asked, else the plan with exactly the shop's features, else `tradeloom` (`DEFAULT_PLAN_KEY`).

## Source Structure

```
src/
  main.ts                      # TCP on 4012, CorrelationLogger, RpcExceptionsFilter, CorrelationInterceptor
  billing.module.ts
  billing.controller.ts        # Every @MessagePattern
  shop-billing/
    shop-billing.service.ts    # Settings → Billing: get (what it pays, what it can do), startCheckout, openPortal, changePlan (spec)
  stripe/
    stripe-account.ts          # The Stripe client from config; payments off without a key (503 on use); appLink
    stripe-catalog.service.ts  # Stripe products and prices made when first paid; product rename; the portal's configuration
    stripe-webhook.service.ts  # Signature, StripeEvent dedupe, re-read the subscription, syncFromStripe (spec)
    stripe-sync.ts             # Pure: stateFromStripe, subscriptionIdOf, itemOf, decideSync (spec)
  plans/
    plan.service.ts            # Plans and prices; update writes every holding shop's features and messages in the same transaction (spec)
    billing-settings.service.ts
  subscriptions/
    subscription.service.ts    # signedUp, approved, setPlan, syncFromStripe, linkCustomer, find (spec)
    billing-events.worker.ts   # The billing-events queue (concurrency 1, runInJobContext)
    plan-grants.ts             # HOLDING_STATES, holdsPlan
  owner/
    owner-shops.service.ts     # The owner area's Shops list (spec); moved from auth-service in B2
```
