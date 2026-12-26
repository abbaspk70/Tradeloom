# Billing Service — CLAUDE.md

## Overview

Plans, prices and what each shop has. Design: `docs/design/billing.md` (built: B2, plans as data; Stripe, trials and payments come with B3–B6).

## Port

```
4012 (TCP — internal only; 4011 is the hosted connector)
```

## Boundary

| | |
|---|---|
| **Owns** | `Plan` (key, name, features, monthly chat messages, offered at signup, position), `PlanPrice` (minor units excl. VAT per currency and interval; a changed amount is a new current row, the old one stays for those paying it, partial unique index `PlanPrice_current_key`), `BillingSettings` (one row: trial, grace, extra pack), `Subscription` (one per shop: plan, state), and **`Tenant.features` and `Tenant.chatMessages`** once the shop exists (approval, Change plan, a plan's edit) |
| **Takes in** | Owner requests from the gateway (`/owner/plans`, `/owner/billing-settings`, `/owner/shops`, `PUT /owner/shops/:tenantId/plan`), the public plan list (`GET /plans`, the signup page), and `BillingEvent` jobs on the `billing-events` queue (`BillingEvents.publish`, `@app/shared` `billing/`): `tenant_signed_up` (after the signup commits) and `tenant_approved` (after an approval commits) from auth-service |
| **Reads, never writes** | `Tenant` (name, approval, features for a subscription made late), `User` (owner, people, last sign-in, for the Shops list), this month's `ChatUsage` (chat-service's, for the Shops list) |
| **Answers (TCP)** | `PLAN_LIST_OFFERED`, `PLAN_LIST`, `PLAN_CREATE`, `PLAN_UPDATE`, `PLAN_DELETE` (409 while a shop has it), `PLAN_SET_PRICES`, `PLAN_REORDER`, `BILLING_SETTINGS_GET` / `_SAVE`, `OWNER_SHOP_LIST`, `OWNER_SHOP_SET_PLAN` (400 for the operator's own shop or an unknown plan, 404 for an unknown shop) |
| **Never** | Decides approval (auth-service); counts chat messages (chat-service); writes any other table; is called by another service over TCP (auth-service only queues) |

Signup itself (auth-service) still creates the tenant with the chosen plan's features and messages, read from `Plan` in the same transaction, so a shop has them before its event is handled.

## States (B2)

`pending` until approval, then `free` on the plan (every shop was free before billing); `trialing`, `active`, `past_due` and `ended` come with trials and payments. Every state but `ended` holds the plan's features and messages (`HOLDING_STATES`, `subscriptions/plan-grants.ts`). A subscription missing when an event or Change plan arrives (a lost event) is made from the plan asked, else the plan with exactly the shop's features, else `tradeloom` (`DEFAULT_PLAN_KEY`).

## Source Structure

```
src/
  main.ts                      # TCP on 4012, CorrelationLogger, RpcExceptionsFilter, CorrelationInterceptor
  billing.module.ts
  billing.controller.ts        # Every @MessagePattern
  plans/
    plan.service.ts            # Plans and prices; update writes every holding shop's features and messages in the same transaction (spec)
    billing-settings.service.ts
  subscriptions/
    subscription.service.ts    # signedUp, approved, setPlan (spec)
    billing-events.worker.ts   # The billing-events queue (concurrency 1, runInJobContext)
    plan-grants.ts             # HOLDING_STATES, holdsPlan
  owner/
    owner-shops.service.ts     # The owner area's Shops list (spec); moved from auth-service in B2
```
