# Billing, plans and the owner admin area

**Status:** proposed 2026-12-26 · decided 2026-12-26: the proposed prices (below), prices in SEK and EUR, Stripe, a company of Tradeloom's own (not phoneneed.se's), plans and prices changed on screens in an owner admin area, never in code. Being built: B1 built 2026-12-26, B2 built 2026-12-26, B3 built 2026-12-27 (Stripe in test mode; tested against a stub of Stripe's API, a run with a real Stripe test account waits for the user's test keys).

## Problem

Shops can sign up for a plan (docs/design/chatbot.md § 1, step 4c), but nothing has a price and nobody pays. The plans themselves are constants in code (`TENANT_PLANS` in `plans.contracts.ts`, `CHAT_MONTHLY_MESSAGES` in `chat.contracts.ts`), so a new price, allowance or plan needs a deploy. The operator's only screen is Signups.

## Decisions

### 1. The owner admin area

Everything Tradeloom's operator (`super_admin`, docs/design/signup-approval.md) manages is on screens in one area of its own, never in code or a one-off screen. A sidebar section **Tradeloom** (shown only to `super_admin`), routes under `/owner/*`:

| Screen | What the operator does there |
|---|---|
| **Signups** | As today (approve, reject, choose the plan); moves from `/signups` to `/owner/signups` (the old address redirects) |
| **Shops** | Every shop: plan, its own deal (if any), billing state (trial, paying, payment failed, cancelled, free), this month's chat messages against its allowance, signed up, last active. Open one: change its plan, give it its own deal, cancel |
| **Plans** | Each plan's name, features, monthly messages, whether new shops can choose it, and its prices (SEK and EUR, monthly and yearly). The billing settings: trial length and messages, grace days after a failed payment, the extra-messages pack |
| **Billing** | Who pays what, failed payments, income per month and currency (from what Stripe reported) |

Later operator work (alerts, observability.md) is added here too. Every owner route is `@Roles(UserRole.SUPER_ADMIN)`; it is the one place that reads across shops, and only these routes may.

### 2. Plans and prices are data

| Model | Columns |
|---|---|
| `Plan` | `key` (`chat`, `chat_pro`, `tradeloom`; unique, never changed), `name`, `features` (`TenantFeature[]`), `monthlyMessages`, `offered` (new shops can choose it), `position` |
| `PlanPrice` | plan, `currency` (`SEK`, `EUR`), `interval` (`month`, `year`), `amount` (minor units, integer, excl. VAT), `stripePriceId`, `current` (the one new shops get; one per plan, currency and interval) |
| `BillingSettings` | one row: `trialDays`, `trialMessages`, `graceDays`, extra pack size and its price per currency (with their Stripe ids) |

The migration seeds them from today's constants and the prices below; the constants are removed and the signup page, the Signups screen and `chatAllowance` read the tables. A plan in use is never deleted (`refuseDeleteInUse`): it is no longer offered.

**Changing a price.** Stripe never changes a price, it only makes new ones. Saving a new amount creates a new Stripe price, marks it `current` and keeps the old row: new shops pay the new price at once, shops already paying keep theirs. **Move shops to the current price** (per plan) moves them at their next renewal, after an email to each shop's admins at least 30 days before (the notice period goes in the terms). Changing a plan's features or messages applies to every shop on it at once (with a confirmation naming how many shops); if a plan should change only for new shops, make a new plan.

### 3. The proposed prices (decided 2026-12-26 as the starting point; changed on the Plans screen)

| Plan | SEK excl. VAT | EUR excl. VAT | Messages a month |
|---|---|---|---|
| Chat | 495 kr / month | €45 / month | 1,000 |
| Chat Pro | 995 kr / month | €89 / month | 3,000 |
| Tradeloom | from 1,995 kr / month | from €179 / month | 5,000 |
| Extra messages | 149 kr per 1,000 | €14 per 1,000 | this month only |

Yearly: two months free (10 × the monthly price). Why these: Swedish small-business website chatbots cost about 400–2,000 kr a month (entry plans about 400–700 kr with about 1,000 replies); Tidio and Intercom charge $0.70–0.99 per conversation. The model costs about 6–15 kr a month for a Chat shop at its full allowance (Haiku 5.5, about $0.0006–0.0015 an answer, chatbot.md § 4), so prices follow the market, not the cost. "From" on Tradeloom: a larger shop gets its own price (§ 5).

### 4. A shop's plan: who owns it

A new **billing-service** (port 4012; 4011 is the hosted connector) owns what a shop has:

| | |
|---|---|
| **Owns** | `Plan`, `PlanPrice`, `BillingSettings`, `Subscription` (one per shop: plan, state, currency, interval, Stripe customer and subscription ids, period end, its own deal), `MessagePack` (extra messages bought, per month), `StripeEvent` (ids of Stripe events handled), and **`Tenant.features` and `Tenant.chatMessages`** (the shop's allowance), moved from auth-service's signup review |
| **Takes in** | Owner requests from the gateway (`/owner/*`); the shop's billing requests (`/billing/*`, admins); Stripe's webhooks (gateway `POST /api/billing/stripe/webhook`, public, raw body); `TenantApproved` jobs on a `tenant-approved` queue (auth-service, after the approval commits) |
| **Reads, never writes** | `Tenant` (name, approval), the shop's admins (`User`, for billing emails), this month's chat count (`ChatMonth`/`ChatUsage`, for the Shops screen) |
| **Calls** | Stripe's API; queues billing emails through `EmailOutbox` after its writes commit |
| **Never** | Decides approval (auth-service); counts chat messages (chat-service); writes any other table |

The gateway keeps checking `Tenant.features` (`@RequiresFeature`), so nothing on the request path calls Stripe. chat-service reads `Tenant.chatMessages` plus this month's `MessagePack`s instead of `chatAllowance(features)`. Signup keeps asking the plan (`Subscription` waits with state `pending`); approval queues `TenantApproved`, and billing-service starts the trial. Alternative considered: billing inside auth-service, which already writes `features`; not chosen, because auth-service already holds sign-in, team, invitations and approval, and Stripe is a concern of its own (memory: clear service boundaries).

### 5. States of a shop's subscription

| State | Features and allowance | How it gets there |
|---|---|---|
| `pending` | none (nobody can sign in anyway) | Signup, waiting for approval |
| `trialing` | the plan's features, `trialMessages` | Approval: `trialDays` (proposed 14) without a card |
| `active` | the plan's | Paid through Stripe Checkout, or renewed |
| `past_due` | the plan's, for `graceDays` (proposed 7) | A renewal payment failed; the admins get an email and a banner with **Update payment** |
| `ended` | none: screens show "Not in your plan" with **Choose a plan**; the chat shows only the contact form; data kept | Trial over without paying, grace over, or cancelled (at the period's end) |
| `free` | the plan's or its own deal's | Set by the operator (phoneneed.se: Tradeloom, free) |

**Its own deal** (Shops screen): a shop may get its own monthly messages, its own features or its own price (a Stripe price made for that shop only, `PlanPrice` not `current`), with a note why. phoneneed.se becomes `free` on Tradeloom when this is built.

### 6. Paying: Stripe

- **Checkout** (subscription mode) when the shop's admin chooses **Choose a plan** in Settings → Billing: plan, monthly or yearly, currency. The currency is offered by the shop's country (Sweden: SEK, elsewhere: EUR); Stripe fixes a customer's currency after its first payment, so changing it later means a new customer.
- **The customer portal** (Settings → Billing → **Manage billing**): card, invoices, receipts, cancel. Plan changes are made in Tradeloom (Settings → Billing), which updates the Stripe subscription with proration, so features and messages change in one place.
- **Webhooks** (`checkout.session.completed`, `customer.subscription.created` / `updated` / `deleted`, `invoice.paid`, `invoice.payment_failed`): the gateway passes the raw body and the `Stripe-Signature` header to billing-service, which checks the signature (`STRIPE_WEBHOOK_SECRET`), skips an event id already in `StripeEvent`, then writes the subscription and the tenant's features and allowance in one transaction. Stripe is the truth for what was paid; the webhook, never the browser's return from Checkout, changes the state.
- **Extra messages**: Settings → Billing or the 100 % email → a one-time Checkout payment for one pack; on `checkout.session.completed` a `MessagePack` for the current month. The chat answers again at once (the allowance check reads the packs).
- **VAT**: prices are excl. VAT. Swedish shops pay 25 % moms; EU businesses with a valid VAT number pay none (reverse charge); outside the EU none. Checkout asks for the company name and VAT number. Proposed: Stripe Tax computes it (about 0.5 % a payment) rather than tax rates kept by hand; to be checked with the company's accountant.
- **Invoices** come from Stripe in the new company's name, with its organisation and VAT numbers.
- **Secrets**: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` in `.env`, required by billing-service, never a code default (root rule 10). Test-mode keys on the throwaway stack and locally; live keys only on the server.
- **Emails** (Tradeloom's own, English like the usage alert): trial ends in 3 days, payment failed, access ended, price change notice (30 days), receipt of extra messages. Stripe's own receipts and invoice emails stay on.

### 7. What a shop sees

Settings → **Billing** (admins): plan, state, next payment or trial end, messages this month (also on Chat → Usage), **Choose a plan** / **Change plan** / **Buy 1,000 messages** / **Manage billing**. Staff see nothing of billing. The signup page shows the offered plans with their prices in SEK and EUR (from `Plan` and `PlanPrice`).

## Before shops can pay (not code)

- **Tradeloom's own company** (decided 2026-12-26: not phoneneed.se's): the Stripe account, invoices, terms and the processing agreement are in its name. phoneneed.se becomes its customer on a `free` plan. **Reopened 2026-12-26, the user decides later**: a new AB (preferably owned by PhoneNeed AB), or PhoneNeed AB renamed to the new brand with "PhoneNeed" kept as the shop's brand (secondary company name or trademark). Against the rename: the customers are other repair shops, PhoneNeed's competitors, and would see the same organisation number; shared risk; a split needed before an investor or a sale.
- **The new brand name** (Tradeloom is to be renamed, the chatbot gets its own name; reopened 2026-12-26, the user decides later): the shortlist and the checks (domains, existing companies) are in a private file on the user's Mac, kept out of this public repo. Before choosing: trademark search (EUIPO, PRV) and Bolagsverket; then the domains at once, the company, the trademark in classes 9 and 42. The rename in code (screens, emails, widget, domain) comes after; internal names (`@tradeloom/*`, containers) stay.
- Terms of service and a privacy policy on Tradeloom's website; the processing agreement (chatbot.md 4e, legal review).
- Tradeloom's own domain (the widget's address, the website Stripe asks for) and email sender (emails.md → the sender for a second shop).
- The Stripe account verified with the company, its bank account and Stripe Tax registered for Sweden.

Everything below can be built and tested before then with Stripe's test mode, which needs no company.

## Build order

1. **B1 The owner area**: the Tradeloom sidebar section, Signups moved to `/owner/signups`, the Shops list (read-only: plan, features, approval, this month's messages). **Built 2026-12-26**: `GET /owner/shops` (`OwnerController`, super admin; `?search=` in name, address, domain and people's emails, `?approval=`, paginated) → auth-service `OWNER_SHOP_LIST` (`OwnerShopsService`: shops and people are auth-service's; this month's `ChatUsage` is read as a report, never written); each shop with its plan, owner, people, last sign-in, chat messages this month against the allowance. The Signups API stays at `/signups`; the screen's old address and the review email link go to `/owner/signups`. A shop's own deal, billing state and Open one come with B2–B6.
2. **B2 Plans as data**: billing-service (port 4012, boundary as § 4), `Plan` / `PlanPrice` / `BillingSettings` / `Subscription` seeded from the constants (every existing shop `free` on its current plan, so nothing changes for anyone), `Tenant.chatMessages`, the Plans screen without Stripe, the signup page and chat-service reading the tables, `TenantApproved` from auth-service; the constants removed. **Built 2026-12-26**: billing-service (`apps/billing-service/CLAUDE.md`); migration `20261226200000_billing_plans` seeds the three plans (in the signup page's order: Chat, Chat Pro, Tradeloom), the prices of § 3 (yearly 10 ×), the settings (14 days, 200 trial messages, 7 grace days, 1,000 messages for 149 kr / €14) and every shop's subscription (the plan with exactly its features, else Tradeloom; `free` when approved, else `pending`) and `chatMessages`. Changes from § 4: one `billing-events` queue carries `tenant_signed_up` and `tenant_approved` (auth-service, after commit); auth-service's signup still writes the chosen plan's features and messages with the tenant (read from `Plan`, an unoffered plan is a 400), so the shop has them at once; approval makes a shop `free` until trials come (B4); pending shops also hold their plan's features (nobody can sign in anyway); the Shops list moved to billing-service; Change plan picks a plan, a shop's own feature set comes back with its own deal (B6). Screens: Plans (`/owner/plans`: list in order ▲▼, edit with a confirmation naming the shops it changes, prices in kr and €, new plan, delete only unused, Billing settings), Change plan on Signups and Shops (`ShopPlanModal`), the signup page from `GET /plans` with prices. The Signups API stays at `/signups` (approve, reject); `PUT /signups/:id/features` is gone.
3. **B3 Stripe in test mode**: Stripe prices made from the Plans screen, Checkout, webhooks, Settings → Billing, the customer portal, plan changes with proration. **Built 2026-12-27** (`apps/billing-service/CLAUDE.md` → Stripe): migration `20261227090000_billing_stripe` (`Plan.stripeProductId`, `PlanPrice` subscriptions, `Subscription` price, currency, interval, Stripe customer and subscription, period end, cancel at period end; `BillingSettings.stripePortalConfigId`; `StripeEvent`). Payments are **off without `STRIPE_SECRET_KEY`** (the server until B7): screens say so, Stripe actions are a 503; the owner's Billing settings show off / test / live. Stripe products and prices are made the first time a shop pays a price (not when the Plans screen saves), so a seeded or edited price needs no Stripe step and test and live accounts each get their own; a renamed plan renames its product. Settings → **Billing** (admins; part of every plan so an ended shop can pay): the plan and what it pays, **Choose a plan** (Checkout in the shop's currency: SEK when its business profile is in kronor, else EUR; then the subscription's), **Change plan** (the subscription's item to the new price, `create_prorations`, Stripe's answer written at once), **Manage billing** (the portal: card, invoices, customer details and VAT number, cancel at the period's end; plan changes there off). Webhooks (`POST /api/billing/stripe/webhook`, raw body): signature checked, event recorded in `StripeEvent` with the write, the subscription re-read from Stripe; handled: `checkout.session.completed` and `customer.subscription.*` (invoice events come with B4's emails). A subscription is applied only to the shop in its metadata whose Stripe customer it is, and only as its one running subscription. Changes from § 5–7: Checkout is open to `free` shops too until trials exist (B4 decides whether an operator-given free plan hides it); the operator's Change plan is refused (409) while a shop pays through Stripe; Stripe Tax is not on (still open); messages this month are on Chat → Usage, not on Billing yet.
4. **B4 Trial and failed payments**: `trialing`, `past_due`, `ended`, the grace days, the billing emails, the banner. **Built 2026-12-27** (`apps/billing-service/CLAUDE.md` → Trials and grace): migration `20261227120000_billing_trials` (`Subscription.trialEndsAt`, `trialReminderSentAt`, `pastDueSince`, index on `state`). Approval starts the trial (`trialDays`, the plan's features, `trialMessages`, no card) **only while payments are on** (a Stripe key) and `trialDays` > 0, else the shop is `free` as before: a trial must never end without a way to pay, so the live server keeps approving shops as `free` until B7. A trialing shop that pays keeps its remaining days (Checkout's `trial_end`, when at least 48 hours are left, Stripe's minimum; closer, it pays at once). An hourly job (`BillingClockWorker`, nothing while payments are off): the reminder 3 days before a trial's end, the end of an unpaid trial (`ended`, features off), and the end of the grace days (`graceDays` after the first failed payment, `pastDueSince`): the Stripe subscription is cancelled and Stripe's answer ends the shop. The emails (Tradeloom's own kinds `billing_trial_ending`, `billing_payment_failed`, `billing_access_ended` with the reason trial / payment / cancelled; to every active admin) follow the state changes, so no invoice webhooks are needed: Stripe updates the subscription when a payment fails. A plan's edit gives trialing shops its features and keeps the trial's messages; a change of `trialMessages` reaches every trialing shop. The banner (admins, every dashboard screen, payments on): days left in a trial without a card, a failed payment (**Update payment**), an ended plan (**Choose a plan**), all to Settings → Billing. Changes from § 5: an operator-given `free` plan keeps **Choose a plan** (the shop may pay anyway; decided with B6's own deals); **still open**: the chat of an `ended` shop is off entirely (the widget answers 404, as without the `chat` feature), not "only the contact form" (§ 5), which needs chat-service to know the state, not just the features.
5. **B5 Extra messages**: the pack, `MessagePack`, the allowance with packs. **Built 2026-12-27**: migration `20261227150000_billing_message_packs` (`MessagePack`: tenant, month, messages, amount and currency as paid, its Checkout session, unique; `ChatMonth.alertedAllowance`). Settings → **Billing** → **Buy 1,000 messages** (admins; a running plan with the chat: trialing, active, past due or free) opens a one-time Checkout (`mode: 'payment'`, the price from `BillingSettings` in the shop's currency as `price_data`, excl. VAT, with an invoice; no Stripe product or price is kept). On the paid `checkout.session.completed` (only for the shop's own Stripe customer, once per session, with the event) a `MessagePack` for the month the event happened (UTC), and the `billing_pack_bought` email to the admins. chat-service's allowance is `Tenant.chatMessages` plus the month's packs (`monthAllowance`), for answers, Usage and statistics; the owner's Shops list counts them too. A pack raises the allowance, so the 80 % and 100 % emails are re-armed for the new one (`alertedAllowance`); those emails now link to Billing to buy more. Chat → Usage links to Billing. Unused pack messages end with the month.
6. **B6 The Billing screen** (owner) and a shop's own deal and price, in four steps:
   - **B6a A shop's own deal and Free. Built 2026-12-27**: migration `20261227180000_billing_shop_deal` (`Subscription.dealMessages` (null: the plan's), `dealFeatures` (empty: the plan's), `dealNote`). The operator's plan dialog (Signups, Shops; `PUT /owner/shops/:tenantId/plan` with `{ plan, free?, deal? }`, `deal: null` removes it) sets the shop's own monthly messages, its own features instead of the plan's and a note; the Shops list shows the deal under the plan. `grantsFor` takes the deal first, in every state but `ended` (also over a trial's messages), and every write of grants (approval, Stripe, a plan's edit, a new `trialMessages`, which skips shops with their own messages) keeps it. **Free, given by Tradeloom** makes a trialing or ended shop `free` on the plan (a pending one is approved first, 400); a shop paying through Stripe cannot change plan or be made free (409: it cancels first) but its deal can change. The deal stays when the plan changes.
   - **B6b A shop's own price. Built 2026-12-27**: migration `20261227210000_billing_shop_prices` (`PlanPrice.tenantId`: a price only that shop pays; `PlanPrice_current_key` now covers the plans' prices only, `PlanPrice_own_current_key` one current own price per shop, plan, currency and interval; `Subscription.planPriceId` checked at the statement's end, so deleting a shop takes its own prices with it). The plan dialog's own deal takes amounts per currency and interval on the chosen plan (blank: the plan's); like a plan's, a changed amount is a new row and the old one stays for whoever pays it, and its Stripe price (same product as the plan) is made when first paid. Own prices belong to one plan: setting another plan stops them. The shop's Checkout and Change plan use its own price, else the plan's (`StripeCatalogService.currentPrice`); Settings → Billing lists the offered plans and any plan with its own prices (also an unoffered one, which it can then pay for), with its amounts in place of the plan's. A shop already paying keeps its Stripe price until it changes plan or interval (moving it is B6d). A plan's price edit never touches own prices. **Still open**: Settings → Billing's toggle says "Yearly (two months free)" as fixed text (`BillingTab.tsx`), wrong for a shop with own prices or a plan whose yearly price is not 10 × its monthly one; it should come from the prices shown.
   - **B6c The owner's Billing screen. Built 2026-12-27**: migration `20261227230000_billing_payments` (`Payment`: Stripe's invoice id, the shop (kept as income without it when the shop is deleted), plan or pack, currency, amount paid with VAT and the VAT in it, when paid). The `invoice.paid` webhook writes one per paid invoice with its event (`PaymentService`; nothing for a 0 invoice such as a trial's first; a customer Tradeloom does not know is still income, logged `payment_customer_unknown`); a subscription's invoice is the plan, any other a pack. **Owner → Billing** (`/owner/billing`; `GET /owner/billing`, `GET /owner/billing/paying`): what each currency brings a month now (active and failed payments, excl. VAT, a yearly price as a twelfth), the last 12 months paid with and without VAT, shops per state, income per month and currency (plans, extra messages, VAT, payments), failed payments with the day the grace days end them, cancellations with their end, and **Who pays what** (shops with a Stripe subscription by name, searchable, paginated: plan, price, own price, state, next payment). Changes from § 1: ended shops are on the Shops screen (state filter still open), not here. **Still open**: refunds (`charge.refunded`) are not subtracted; the Stripe webhook endpoint must send `invoice.paid` (set when the live endpoint is made, B7).
   - **B6d A new price for those paying the old one. Built 2026-12-27**: migration `20261228090000_billing_price_moves` (`Subscription.priceMoveToId`, the price it moves to, and `priceMoveAt`). Owner → Plans → **Earlier prices** (a plan with shops; `GET /owner/plans/:key/price-moves`) lists the shops paying through Stripe (trialing, active, past due) whose price is not the one they would get now: the plan's current price in their currency and interval, or their own (B6b) when they have one, so an own price given to a paying shop is reached the same way. **Move N shops to the current price** (`POST`, with a confirmation) writes each move and emails the shop's admins at once (`billing_price_change`: plan, old and new amount excl. VAT, the day); a shop told already is not told again, and a move whose email cannot be queued is undone. `PRICE_NOTICE_DAYS` (30) later the hourly clock puts the Stripe subscription's item on the new price with `proration_behavior: 'none'`, so the period paid stays as paid and the new amount is charged from the next renewal; Stripe's answer goes through `syncFromStripe`. A move is dropped when the shop pays another price first (it changed plan or interval), stops paying or ends. The move goes to the price the shop was told of, even if the plan's price changed again meanwhile (then it is listed again for a new notice). Changes from § 2: the move is not at "the next renewal at least 30 days away" but 30 days after the email, charged from the renewal after that; the notice period is a constant, not a setting, until the terms are written (§ Still open).
   - **B6e The gaps after B6d. Built 2026-12-27**: migrations `20261228100000_tenant_chat_contact_only` and `20261228110000_billing_payment_refunds`. **An ended shop keeps its chat's contact form** (§ 5): billing-service writes `Tenant.chatContactOnly` with the grants (true when the shop ends and its plan or own deal had the chat); the widget then loads (without suggested questions), takes each visitor message without answering (no Claude API, no allowance: the reply the widget already shows when a month's messages are used up, "The chat cannot answer right now. Leave your details…", and the contact form), and the lead reaches the shop by email (`chat_lead_alert`); the shop's own chat screens stay closed until it pays. The trial-ending and access-ended emails say so. **Refunds** (`charge.refunded`): the charge's invoice is found through Stripe's invoice payments, and its running refunded total and VAT share are written on the payment (only upwards, so a late older event changes nothing); the Billing screen takes them off (a Refunded column; VAT net of refunds; the 12 months' total). **The yearly toggle** says "Yearly (N months free)" only when every plan shown saves the same whole months, else "Yearly", and each plan's yearly price shows what it saves. **Shops** filters by billing state (`?state=`).
7. **B7 Live**: after "Before shops can pay": live keys on the server, one real payment by the operator's own test shop, refunded.

## Still open

- After `ended`: how long a shop's data is kept before it is deleted (proposed: 12 months, with an email a month before), and whether the chat's contact form keeps working (proposed: yes, so its customers still reach it).
- Pay before or after approval: proposed after (approval starts the trial, no card needed). Revisit if signups turn into spam once approval is dropped.
- Stripe Tax or tax rates by hand (§ 6), with the accountant.
- The notice period for a price change (proposed 30 days) and the cancellation terms, in the terms of service.
- Whether the Tradeloom plan is sold by self-signup at its "from" price or only by agreement (its own price, § 5).

### Gaps in what is built (noted 2026-12-27, after B6d)

Each is a later step, not a bug in what B2–B6 promise:

1.–4. Refunds, an ended shop's contact form, the yearly label and the Shops state filter: **done in B6e (2026-12-27)**.
5. **No run against a real Stripe test account yet**: everything is tested against a stub of Stripe's API. Waits for the user's test key (`STRIPE_SECRET_KEY=sk_test_…` in `tradeloom-platform/.env`, set by the user, never pasted in chat): Checkout with a test card, the portal, a renewal, a failing card, `stripe listen` forwarding the webhooks.
6. **The price notice is a constant** (`PRICE_NOTICE_DAYS` = 30, B6d), not a setting, until the terms of service fix it.
7. **Before live payments (B7, not code)**: the company, the brand and domain, terms and privacy policy, Stripe Tax or rates by hand (with the accountant); then live keys on the server and the live webhook endpoint, which must send `invoice.paid` (else no payments are recorded) and `charge.refunded` (else refunds stay in the income) besides `checkout.session.completed` and `customer.subscription.*`.

## Verification

- Unit: the state machine (§ 5) for every webhook in every state; the same event twice changes nothing; a webhook with a wrong signature is refused; features and allowance follow the plan, its own deal and the packs; a price change makes a new price and leaves paying shops alone.
- Throwaway stack with Stripe test mode (test keys, `stripe listen` forwarding webhooks): sign up, approve, trial, pay with a test card, renewal, a failing card (`past_due`, then `ended` after grace), cancel, buy extra messages, change plan; the gateway refuses the ended shop's routes with 403 and the chat shows the contact form.
- Owner routes: 403 for `tenant_admin` and `user`; a shop's admin never sees another shop's billing.

### The real Stripe test-mode run (gap 5; before B7)

Everything so far is tested against a stub of Stripe's API. This run uses a real Stripe account in **test mode** (no company needed, no real money) on the Mac.

**The user does (never pasted in chat):**
1. In Stripe's dashboard, test mode: Developers → API keys → the secret key (`sk_test_…`).
2. Put it in `tradeloom-platform/.env` as `STRIPE_SECRET_KEY=sk_test_…`.
3. Install the Stripe CLI (`brew install stripe/stripe-cli/stripe`) and run `stripe login` once (it opens the browser).

**Then the run** (throwaway stack, `STRIPE_API_URL` unset so the real API is used; `stripe listen --forward-to http://127.0.0.1:4900/api/billing/stripe/webhook --events checkout.session.completed,customer.subscription.created,customer.subscription.updated,customer.subscription.deleted,invoice.paid,charge.refunded` gives the webhook secret for `STRIPE_WEBHOOK_SECRET`):
- Checkout with test card `4242 4242 4242 4242`, the subscription active, a `Payment` recorded with Stripe's VAT fields as they really come.
- Checkout during a trial (`trial_end` kept); a card needing 3-D Secure (`4000 0025 0000 3155`).
- Change plan (proration on the next invoice), the portal (card, invoices, cancel at period end).
- A renewal and a failing card with Stripe's test clocks (`past_due`, the email, then the grace end cancelling it).
- Buy 1,000 messages (one-time Checkout, the pack and its invoice).
- A refund from Stripe's dashboard (`charge.refunded` → the payment's `refunded`).
- A price move (B6d): the item on the new price without proration, seen on the upcoming invoice.

Whatever differs from the stub is fixed in code and in the stub, so later tests keep matching Stripe.

