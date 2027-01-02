# Billing Service — CLAUDE.md

## Overview

Plans, prices, what each shop has and what it pays. Design: `docs/design/billing.md` (built: B2, plans as data; B3, Stripe in test mode: Checkout, the portal, plan changes, webhooks; B4, trials, the grace days after a failed payment, the billing emails; B5, extra chat messages; B6a, a shop's own deal and Free; B6b, a shop's own price; B6c, payments and the owner's Billing screen; B6d, moving shops off an earlier price; B6e, refunds and an ended shop's contact form).

## Port

```
4012 (TCP — internal only; 4011 is the hosted connector)
```

## Boundary

| | |
|---|---|
| **Owns** | `Plan` (key, name, features, monthly chat messages, chat services (`chatServices`: how many of the chat's own services a shop may keep), offered at signup, position, its Stripe product), `PlanPrice` (minor units excl. VAT per currency and interval, its Stripe price; a changed amount is a new current row, the old one stays for those paying it, partial unique index `PlanPrice_current_key`; with `tenantId`, a shop's own price, `PlanPrice_own_current_key`), `BillingSettings` (one row: trial, grace, extra pack, the Stripe portal's configuration, `approveSignupsByHand`: off only while payments are on (400 otherwise; switched back on when the service starts without Stripe keys), read by auth-service, signup-approval.md), `Subscription` (one per shop: plan, state; what it pays: price, currency, interval, Stripe customer and subscription, period end, cancel at period end), `StripeEvent` (webhook events handled), `MessagePack` (extra chat messages bought for a month), `Payment` (paid Stripe invoices: the owner's income), the subscription's trial end, reminder sent, first failed payment and when it ended (`trialEndsAt`, `trialReminderSentAt`, `pastDueSince`, `endedAt`: set on entering `ended`, kept through later events, cleared on leaving it; tenant-service deletes an ended shop from it), the shop's own deal (`dealMessages`, `dealFeatures`, `dealNote`), a coming move to a new price (`priceMoveToId`, `priceMoveAt`), and **`Tenant.features`, `Tenant.chatMessages`, `Tenant.chatServices` and `Tenant.chatContactOnly`** once the shop exists (approval, Change plan, a plan's edit, Stripe) |
| **Takes in** | Owner requests from the gateway (`/owner/plans`, `/owner/plans/:key/price-moves`, `/owner/billing-settings`, `/owner/billing`, `/owner/shops`, `PUT /owner/shops/:tenantId/plan`), the public plan list (`GET /plans`, the signup page), and `BillingEvent` jobs on the `billing-events` queue (`BillingEvents.publish`, `@app/shared` `billing/`): `tenant_signed_up` (after the signup commits) and `tenant_approved` (after an approval commits, or a demo's hand-over is accepted) from auth-service, and a demo's `demo_created` (its subscription `free` on the Demo plan) and `demo_plan_chosen` (the plan waits `pending` until the owner accepts; only while the tenant is a demo; go-to-market.md M3); the shop's billing requests (`/billing`, `/billing/checkout`, `/billing/portal`, `/billing/pack`, `PUT /billing/plan`: its admins, by the payload's `tenantId`); Stripe's webhooks (`POST /api/billing/stripe/webhook`: the raw body and `Stripe-Signature`, checked here) |
| **Reads, never writes** | `Tenant` (name, approval, features for a subscription made late), `User` (owner, people, last sign-in, for the Shops list; the paying admin's email for the Stripe customer, by id and tenant), `BusinessProfile.currency` (SEK pays in SEK, everyone else in EUR), the shop's active admins (`User`, `TENANT_ADMIN`, for the billing emails), this month's `ChatUsage` (chat-service's, for the Shops list; its allowance adds this month's packs), `RetentionSettings.endedShopMonths` (tenant-service's: the day an ended shop's data goes, in `billing_access_ended` as `deletesAt`) |
| **Calls** | Stripe's API (`StripeAccount`): products and prices, customers, Checkout, the portal, subscriptions. Never on the request path of anything but Settings → Billing and the webhook (and the hourly clock, which cancels subscriptions past their grace days). Queues the billing emails (`EmailOutbox`, after the change commits): `billing_trial_ending`, `billing_payment_failed`, `billing_access_ended`, `billing_pack_bought`, `billing_price_change` |
| **Answers (TCP)** | `PLAN_LIST_OFFERED`, `PLAN_LIST`, `PLAN_CREATE`, `PLAN_UPDATE`, `PLAN_DELETE` (409 while a shop has it), `PLAN_SET_PRICES`, `PLAN_REORDER`, `PLAN_PRICE_MOVES_GET`, `PLAN_PRICE_MOVES_START`, `BILLING_SETTINGS_GET` / `_SAVE`, `OWNER_SHOP_LIST`, `OWNER_BILLING_GET`, `OWNER_BILLING_PAYING`, `OWNER_SHOP_SET_PLAN` (plan, `free`, own deal; 400 for the operator's own shop, an unknown plan or Free for a pending shop, 404 for an unknown shop, 409 for a plan change or Free of a shop paying through Stripe), `BILLING_SHOP_GET`, `BILLING_CHECKOUT_START`, `BILLING_PORTAL_OPEN`, `BILLING_PACK_BUY` (409 without a running plan with the chat), `BILLING_PLAN_CHANGE`, `BILLING_STRIPE_WEBHOOK` |
| **Never** | Decides approval (auth-service); counts chat messages (chat-service); writes any other table; is called by another service over TCP (auth-service only queues) |

Signup itself (auth-service) still creates the tenant with the chosen plan's features and messages, read from `Plan` in the same transaction, so a shop has them before its event is handled.

## Stripe (B3)

- **Payments are off without `STRIPE_SECRET_KEY`** (the live server until B7): the service starts, `payments` is `off` on the screens, every Stripe action is a 503. With a key, `STRIPE_WEBHOOK_SECRET` and `APP_URL` are required. `sk_test_`/`rk_test_` keys are test mode (`payments: 'test'`), live keys only on the server. `STRIPE_API_URL` points the SDK at a stub for tests; never set it on the server. The SDK is pinned (`stripe` 23.3.0, API version `2026-11-18.endive`).
- **Stripe products and prices are made when first paid** (`StripeCatalogService.currentPrice`), with idempotency keys (`plan-product-<key>`, `plan-price-<id>`), and saved with `updateMany … stripeXId: null` so two shops at once share one. A renamed plan renames its product. The portal's configuration is made once (card, invoices, customer details, cancel at the period's end; plan changes off, because they are made in Tradeloom).
- **Stripe is the truth for what was paid.** `SubscriptionService.syncFromStripe` writes a Stripe subscription as Stripe has it (a webhook re-reads it, so late or repeated events cannot undo a newer state): plan from the price (`PlanPrice.stripePriceId`), state (`stateFromStripe`), period, whether it ends instead of renewing (`endsWithoutRenewal`: `cancel_at_period_end`, or `cancel_at`, which Stripe's portal sets when a shop cancels), and the shop's features (none when `ended`). It is found by `metadata.tenantId` (set at Checkout) and applied only to that shop's own Stripe customer and only as its one running subscription (`decideSync`; a second one is logged `stripe_subscription_second_subscription` for a refund by hand). The webhook's event id goes into `StripeEvent` in the same transaction, so an event is applied once.
- **Checkout** is open in `trialing`, `free` and `ended` (not paying through Stripe); a free shop that pays becomes `active`, so the operator's Change plan is refused for it (409) while it pays. **Change plan** updates the subscription's one item to the new price and syncs Stripe's answer at once; the prorated difference is invoiced at once (`always_invoice`: charged with the card, or credited to the customer's balance for the next invoices). On the next invoice instead, a yearly plan or a move to yearly (Stripe starts a new period without an invoice in its flexible billing mode) would run unpaid for up to a year. `payment_behavior: 'pending_if_incomplete'`: a declined card leaves the plan as it was (409 naming the card); Stripe keeps the change pending on an open invoice it never retries and drops it after 23 hours. The currency is the subscription's once paid (Stripe fixes it per customer).
- VAT: prices are `tax_behavior: 'exclusive'`; Checkout collects the address and VAT number. Stripe Tax is not switched on (billing.md § 6, still open with the accountant).

## States (B2–B4)

`pending` until approval, then `trialing` while payments are on (else `free` on the plan, as every shop was before billing); `active`, `past_due` and `ended` from Stripe, `ended` also when an unpaid trial ends. Every state but `ended` holds the plan's features (or the deal's own features); `ended` keeps only `chatContactOnly` (true when the plan or deal had the chat: the website's chat takes contact requests, chat-service decides how); the messages are the deal's own, else the plan's, except `trialMessages` in a trial (`grantsFor`, `subscriptions/plan-grants.ts`). `shopPlanSelect` / `toShopPlan` (`@app/shared` `billing/`) are the one shape of a shop's plan in the Signups and Shops lists. Every write of a state writes the grants in the same transaction (`applyGrants`). A subscription missing when an event or Change plan arrives (a lost event) is made from the plan asked, else the plan with exactly the shop's features, else `tradeloom` (`DEFAULT_PLAN_KEY`).

## Trials and grace (B4)

- **A trial starts only while payments are on** (`approved`): without Stripe keys, or with `trialDays` 0, an approved shop is `free`. A trial that ends must have a way to pay.
- **`BillingClockWorker`** (the `billing-clock` queue, its own; an hourly job scheduler, once however many instances run; does nothing while payments are off): reminds trials without a Stripe subscription ending within 3 days (`remindTrialEnding`: claims `trialReminderSentAt` first, so once per trial), ends those past `trialEndsAt` (`endTrial`: a conditional `updateMany`, so a payment at the same moment wins), and cancels in Stripe the `past_due` subscriptions whose first failure (`pastDueSince`, kept through Stripe's retries) is `graceDays` old; Stripe's answer goes through `syncFromStripe`. A failing shop is logged (`billing_clock_failed`) and counted; the next hour tries again.
- **The emails follow state changes in `syncFromStripe`** (after commit, not for a repeated event): into `past_due` → `billing_payment_failed`; into `ended` → `billing_access_ended` (reason `payment` after `past_due`, else `cancelled`). `BillingEmailsService.toAdmins` queues one per active admin. A trial with a card is Stripe's `trialing` (its `trial_end` written as `trialEndsAt`); it is paid at the end, so the clock leaves it alone.
- **Checkout during a trial** passes the trial's end (`trial_end`) when at least 48 hours are left (Stripe's minimum), so paying early does not cost the remaining days.

## Extra messages (B5)

- **Buy** (`ShopBillingService.buyPack`): a one-time Checkout for one pack in the shop's currency (`price_data` from `BillingSettings`, excl. VAT, `invoice_creation` on, metadata `kind: 'message_pack'`, `messages`, `tenantId`). Open in `trialing`, `active`, `past_due` and `free` with the `chat` feature (`canBuyPack`).
- **Paid** (`MessagePackService.record`, from the webhook before the subscription path: `isPack`): only a paid session of the shop's own Stripe customer; the pack (month of the event on the shop's clock, `shopMonth`; messages from the metadata; amount and currency as paid) and the event in one transaction, unique per Checkout session; then `billing_pack_bought` to the admins. Anything else is logged (`message_pack_customer_mismatch`, `_not_paid`, `_no_messages`) and the event recorded.
- **Counted by chat-service** (`monthAllowance`: `Tenant.chatMessages` + the month's packs). Billing never writes the chat's tables; chat-service never writes `MessagePack`.

## Own deals (B6a)

- **The operator's plan dialog** sets `dealMessages` (null: the plan's), `dealFeatures` (empty: the plan's) and `dealNote` (`setPlan`; `deal` absent keeps it, `null` removes it). The deal is the shop's, not the plan's: it stays through plan changes, Stripe and a plan's edit, and only `ended` overrides it.
- **Free** (`free: true`) makes a shop `free` on the plan from a trial or `ended`; never while it pays through Stripe (409) or is pending (400).
- **Own prices** (B6b, `deal.prices`; `writeOwnPrices`, `subscriptions/own-prices.ts`): `PlanPrice` rows with the shop's `tenantId` on its plan, written in `setPlan`'s transaction (an unchanged amount keeps its row and Stripe price, a changed one is a new row, a left-out one stops; another plan's stop). `currentPrice(tenantId, …)` takes the shop's own first; `PlanService.listForShop` and `canPayFor` let the shop see and pay for a plan it has own prices on even when not offered. Every read of a plan's prices filters `tenantId: null`. A paying shop's Stripe subscription is not moved.

## Payments and the owner's Billing screen (B6c)

- **`invoice.paid`** (`PaymentService`, routed first by the webhook): a paid invoice becomes a `Payment` with its event in one transaction (`paidInvoiceOf`: a subscription's invoice is `plan`, any other `pack`; VAT from `total_taxes`; nothing for a 0 invoice or a currency other than SEK and EUR). The shop is the one whose Stripe customer paid; an unknown customer's payment is kept without a shop (`payment_customer_unknown`). A deleted shop's payments stay (`tenantId` set null): they are income.
- **`OwnerBillingService`**: `overview` (income per month on the shop's clock (`SHOP_TIME_ZONE`), currency and kind for 12 months by one grouped query; what `active` and `past_due` subscriptions bring a month; shops per state; `past_due` with the grace end; cancelling) and `paying` (shops with a Stripe subscription in `trialing`, `active` or `past_due`, by name, paginated). Read-only.
- **Refunds** (B6e, `charge.refunded`, `PaymentService.refund`): the charge's payment intent → Stripe's invoice payments → the invoice's `Payment`; `refundOf` writes the running refunded total (at most what was paid) and its VAT share with the event, only upwards. The overview subtracts both.

## A new price for those paying an earlier one (B6d)

- **`PriceMoveService`** (`price-moves/`): `list` (a plan's Stripe-paying shops whose price is not `targetPrice`: their own current price in the slot, else the plan's), `start` (writes `priceMoveToId` / `priceMoveAt` = now + Billing settings' `priceNoticeDays` (30 by default; a started move keeps its date) by a conditional `updateMany`, then `billing_price_change` to the admins; a failed email undoes the move), `move` (the clock, once `priceMoveAt` passed: the Stripe item on the told price, `proration_behavior: 'none'`, then `syncFromStripe`; dropped when the shop no longer pays, pays that price, or changed plan, currency or interval).
- **`syncFromStripe` clears a move** whenever the shop's price changes or it ends, so Change plan and the move itself finish it.

## Source Structure

```
src/
  main.ts                      # TCP on 4012, CorrelationLogger, RpcExceptionsFilter, CorrelationInterceptor
  billing.module.ts
  billing.controller.ts        # Every @MessagePattern
  shop-billing/
    shop-billing.service.ts    # Settings → Billing: get (what it pays, what it can do, the trial's end), startCheckout (keeps a trial's days), openPortal, changePlan (spec)
  stripe/
    stripe-account.ts          # The Stripe client from config; payments off without a key (503 on use); appLink
    stripe-catalog.service.ts  # Stripe products and prices made when first paid; product rename; the portal's configuration
    stripe-webhook.service.ts  # Signature, StripeEvent dedupe, re-read the subscription, syncFromStripe (spec)
    stripe-sync.ts             # Pure: stateFromStripe, subscriptionIdOf, itemOf, decideSync (spec)
  price-moves/
    price-move.service.ts      # targetPrice, list, start (notice emails), due, move (Stripe item, no proration) (spec)
  payments/
    payment.service.ts         # paidInvoiceOf, isPayment, record (a paid invoice with its event) (spec)
  packs/
    message-pack.service.ts    # isPack, record (the paid pack with its event; the email), thisMonth; chatMonth (the shop's month, as chat-service's usageMonth) (spec)
  plans/
    plan.service.ts            # Plans and prices; update writes every holding shop's features and messages in the same transaction (trials keep the trial's messages) (spec)
    billing-settings.service.ts # The one row; a new trialMessages reaches every trialing shop
  subscriptions/
    subscription.service.ts    # signedUp, approved (trial or free), demoCreated, demoPlanChosen, endTrial, remindTrialEnding, setPlan (plan, Free, own deal), syncFromStripe (+ its emails), linkCustomer, find (spec)
    billing-emails.service.ts  # toAdmins: one billing email per active admin, on the email queue
    billing-clock.worker.ts    # Hourly: trial reminders, trial ends, grace ends, price moves (spec)
    billing-events.worker.ts   # The billing-events queue (concurrency 1, runInJobContext)
    plan-grants.ts             # HOLDING_STATES, holdsPlan, grantsFor (the deal over the plan) (spec)
  owner/
    owner-shops.service.ts     # The owner area's Shops list, demos left out (spec); moved from auth-service in B2
    owner-billing.service.ts   # The owner's Billing screen: overview, paying (spec)
```
