# Notification Service — CLAUDE.md

## Overview

Sends the emails other services queue, and the operator's alert emails. Design and texts: `docs/design/emails.md`; alerts: `docs/tech-debt/observability.md` → How O2 and O6 are built.

## Port

```
4008 (TCP — internal only)
```

## Boundary

| | |
|---|---|
| **Owns** | Rendering and sending emails (the default texts, each shop's own texts `EmailTemplate`, the layout, SMTP), retries, the email log `EmailMessage`, and how long email data is kept; sending the operator's alerts to `ALERT_EMAIL` |
| **Takes in** | Jobs on the `email` queue (`EMAIL_QUEUE`): `EmailJob` (`@app/shared`, `email/`): `{ tenantId, kind, to?, data, ref, onceKey? }`, one data type per kind (`EmailData`), so a producer sending the wrong data fails the build. Producers queue with `EmailOutbox.queue` (`EmailOutboxModule`) after their transaction commits. Jobs on the `alert` queue (`ALERT_QUEUE`): `AlertJob` (`@app/shared`, `alerts/`), raised by every service's `RpcExceptionsFilter` (an unexpected error), the gateway's `MicroserviceErrorsFilter`, the gateway's `POST /client-errors` (`browser_error`: a dashboard screen broke, with its path) and every worker's last failed attempt (`raiseAlert`, `alertOnFinalFailure`); one job per kind of error and hour (its job id) |
| **Reads, never writes** | The tenant's `BusinessProfile` (`ShopService`): sender name, Reply-To, the shop's own address (emails to the shop, `EMAIL_RECIPIENT`), footer, language and currency. Without a profile: the tenant's name and no address. Its first active `ShopLocation` (the locations list's order): where a returned device is collected (`{shop_address}`). Tradeloom's own `OperatorProfile` (`ShopService.operatorContacts`): the website and support address in the footer of Tradeloom's own emails |
| **Answers (TCP)** | `EMAIL_LIST_FOR` (a record's emails: kind, status, error, sentAt), `EMAIL_RETRY` ("Send again" for a failed one; 404 outside the tenant, 409 unless failed or when its job is gone), `EMAIL_TEMPLATE_LIST` / `_SAVE` / `_RESET` / `_PREVIEW` (the shop's texts, Settings → Emails; an unknown placeholder 400) |
| **Never** | Decides when an email is sent or to whom; knows what a trade-in status means (the producer picks the kind); writes another domain's tables; is called over TCP by another service (producers only queue); logs or stores an address or an email's content |

## Source Structure

```
src/
  notification.module.ts
  main.ts                  # TCP on 4008, CorrelationLogger, RpcExceptionsFilter, CorrelationInterceptor
  email-worker.service.ts  # The queue worker: log → shop → render → SMTP → log; retry() for "Send again"
  alert-worker.service.ts  # The `alert` queue: renders an AlertJob and sends it to ALERT_EMAIL; without it alerts are dropped (`alerts_off` at start)
  email-log.service.ts     # EmailMessage: start (once-only keys), sent, failed (addresses removed), list, failedJobId, requeued
  shop.service.ts          # The business profile as the emails need it
  smtp-sender.service.ts   # nodemailer; SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM_ADDRESS required; SMTP_TIMEOUTS (connect and greeting 15 s, DNS 10 s, a silent socket 60 s)
  email.controller.ts      # EMAIL_LIST_FOR, EMAIL_RETRY
  email-template.service.ts    # EmailTemplate: list (own or default), textFor (the worker), save, reset, preview (example data)
  email-template.controller.ts # EMAIL_TEMPLATE_LIST, _SAVE, _RESET, _PREVIEW
  templates/
    text-format.ts         # The body format (paragraphs, ## heading, 1. list, **bold**) → HTML (every value escaped, links) and plain text, the layout and footer
    render-email.ts        # DEFAULT_TEXTS, PREVIEW_CONTENT, kind → its placeholder values
    trade-in-request.ts    # Default texts and placeholder values of emails 1 (customer) and 2 (shop), Swedish
    trade-in-status.ts     # Default texts and values of the status emails 3–6 (arrived, final price as offered / lower, paid, returned by post / pickup)
    chat-lead.ts           # The chat's lead email to the shop (chat_lead_alert): the contact details, the question, the conversation's last 20 lines (the bot's [words](address) links as "words (address)", replyAsText); the visitor's copy (chat_lead_received): a thank-you with nothing the visitor typed; the booking confirmation (chat_booking_confirmed): the shop's agreed time, note and the booking location's address (chat-service sends it; else the first active location); the lead email names the visitor's chosen location; Swedish
    alert.ts               # The operator's alert email (English): what, service, queue and job, the screen (browser errors), error (addresses removed), tenant and record ids, correlation id, time
    tradeloom.ts           # Tradeloom's own emails (TRADELOOM_EMAIL_KINDS: the password reset, the team invitation, the signup emails, the chat usage email at 80 % and 100 %, the chat's weekly summary, the chat's price list not updated (chat_price_list_problem), billing-service's trial ending, payment failed, access ended and extra messages bought): fixed texts in Swedish and English (`tradeloom-sv.ts`, `tradeloom-en.ts`: the texts and the sentences values are built from; `tradeloom.spec.ts` checks both have every kind with the same placeholders), sent as the product (`BRAND_NAME`, `@tradeloom/brand`) with no shop details
```

## Rules

- **Once only:** a job with `onceKey` is sent at most once per tenant and key (`EmailMessage @@unique([tenantId, onceKey])`). A job whose key was sent, or is held by another job, is skipped (`email_skipped`); a key whose email failed for good passes to the next job.
- **Retries:** `EMAIL_JOB_OPTIONS` (5 attempts, backoff from 30 s). An attempt's error is written to the log with the row still `queued`; after the last attempt, or an `UnrecoverableError` (no recipient), the row is `failed`. Completed jobs are removed at once and failed ones after 7 days (`FAILED_EMAIL_KEPT_SECONDS`): jobs hold an address and a name. "Send again" retries the failed job while it exists.
- **No personal data in the log:** `EmailMessage` holds the kind, the record (`refType`, `refId`), the key, the status, the time and the error with addresses removed (`withoutAddresses`); logs carry `{ event, tenantId, kind, resourceType, resourceId }`, never an address.
- **Texts are the shop's, the layout is ours:** a kind is sent with the tenant's `EmailTemplate` row, else its default (`DEFAULT_TEXTS`, Swedish only for now). A text may use only its kind's placeholders (`EMAIL_PLACEHOLDERS`, `unknownPlaceholders` in `@tradeloom/contracts`), checked on save and preview. The structure is parsed before values are filled, so a value never becomes markup. A new kind: its name in `EMAIL_KINDS` and `EMAIL_KIND_LABELS`, its placeholders in `EMAIL_PLACEHOLDERS`, its data type in `EmailData`, its recipient in `EMAIL_RECIPIENT`, its default text, values and example data in `render-email.ts`, a spec.
- **Tradeloom's own emails** (`TRADELOOM_EMAIL_KINDS` in `@tradeloom/contracts`: `password_reset`, `team_invite`, `signup_review_alert`, `signup_approved`, `signup_received`, `email_confirm`, `chat_usage_alert`, `chat_weekly_summary`, `chat_price_list_problem`, `billing_trial_ending`, `billing_payment_failed`, `billing_access_ended`, `billing_pack_bought`, `billing_price_change`, `demo_interest_alert`: a demo's I want this to each super admin, go-to-market.md M3b) are not the shop's: no `EmailTemplate`, not in Settings → Emails, sent with `tradeloomSender(language, contacts)` (the product's name from `@tradeloom/brand`; the footer and Reply-To are Tradeloom's website and support address from its company details, none before they are set; no shop footer) and the language's fixed text, always to the job's `to`. The language is the job's `language` (the recipient's `User.language`, set by the producer), else the shop's business profile language (`ShopService.locale`), else Swedish (docs/design/languages.md, step 3). A new Tradeloom kind gets its text and phrases in every language file. The address is the same `SMTP_FROM_ADDRESS` until Tradeloom has a domain of its own.
- **Links** to Tradeloom use `APP_URL` (required).
- **Alerts are not shop emails:** no `EmailMessage` row (they belong to no shop), not on the `email` queue (a broken email queue still gets reported), sent as "Tradeloom alerts" to `ALERT_EMAIL`. They hold ids, the service, the queue and the error text with addresses removed (`withoutAddresses`), never request data. A failing alert is only logged (`alert_not_sent`), never alerted again.

## Configuration

`APP_URL`, `SMTP_HOST`, `SMTP_PORT` (465: TLS from the start, else STARTTLS), `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM_ADDRESS` (a sender verified with the provider), plus `DATABASE_URL` and Redis. The service refuses to start without them. `ALERT_EMAIL` (optional): the operator's address for alerts; unset = alerts off (development, test stacks). Development: `docker-compose.dev.yml`'s mail catcher (`mailpit`, SMTP on 4025, web UI on http://localhost:4026, any login), values in `.env.example`. Server: Brevo's relay (`smtp-relay.brevo.com`, 587).

## Development

```bash
# From tradeloom-platform/
docker compose -f docker-compose.dev.yml up -d mailpit
npm run start:notification:dev
```
