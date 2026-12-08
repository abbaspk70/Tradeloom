# Notification Service — CLAUDE.md

## Overview

Sends the emails other services queue. Design and texts: `docs/design/emails.md`.

## Port

```
4008 (TCP — internal only)
```

## Boundary

| | |
|---|---|
| **Owns** | Rendering and sending emails (templates, SMTP), retries, the email log `EmailMessage`, and how long email data is kept |
| **Takes in** | Jobs on the `email` queue (`EMAIL_QUEUE`): `EmailJob` (`@app/shared`, `email/`): `{ tenantId, kind, to?, data, ref, onceKey? }`, one data type per kind (`EmailData`), so a producer sending the wrong data fails the build. Producers queue with `EmailOutbox.queue` (`EmailOutboxModule`) after their transaction commits |
| **Reads, never writes** | The tenant's `BusinessProfile` (`ShopService`): sender name, Reply-To, the shop's own address (emails to the shop, `EMAIL_RECIPIENT`), footer, language and currency. Without a profile: the tenant's name and no address |
| **Answers (TCP)** | `EMAIL_LIST_FOR` (a record's emails: kind, status, error, sentAt), `EMAIL_RETRY` ("Send again" for a failed one; 404 outside the tenant, 409 unless failed or when its job is gone) |
| **Never** | Decides when an email is sent or to whom; knows what a trade-in status means; writes another domain's tables; is called over TCP by another service (producers only queue); logs or stores an address or an email's content |

## Source Structure

```
src/
  notification.module.ts
  main.ts                  # TCP on 4008, CorrelationLogger, RpcExceptionsFilter, CorrelationInterceptor
  email-worker.service.ts  # The queue worker: log → shop → render → SMTP → log; retry() for "Send again"
  email-log.service.ts     # EmailMessage: start (once-only keys), sent, failed (addresses removed), list, failedJobId, requeued
  shop.service.ts          # The business profile as the emails need it
  smtp-sender.service.ts   # nodemailer; SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM_ADDRESS required
  email.controller.ts      # EMAIL_LIST_FOR, EMAIL_RETRY
  templates/
    blocks.ts              # Block → HTML (every value escaped) and plain text, the layout and footer
    render-email.ts        # kind → template
    trade-in-request.ts    # Emails 1 (customer) and 2 (shop) of docs/design/emails.md, Swedish
```

## Rules

- **Once only:** a job with `onceKey` is sent at most once per tenant and key (`EmailMessage @@unique([tenantId, onceKey])`). A job whose key was sent, or is held by another job, is skipped (`email_skipped`); a key whose email failed for good passes to the next job.
- **Retries:** `EMAIL_JOB_OPTIONS` (5 attempts, backoff from 30 s). An attempt's error is written to the log with the row still `queued`; after the last attempt, or an `UnrecoverableError` (no recipient), the row is `failed`. Completed jobs are removed at once and failed ones after 7 days (`FAILED_EMAIL_KEPT_SECONDS`): jobs hold an address and a name. "Send again" retries the failed job while it exists.
- **No personal data in the log:** `EmailMessage` holds the kind, the record (`refType`, `refId`), the key, the status, the time and the error with addresses removed (`withoutAddresses`); logs carry `{ event, tenantId, kind, resourceType, resourceId }`, never an address.
- **Templates are code:** Swedish texts only for now; a shop with another language gets them until its texts exist. A new kind: its data type in `EmailData`, its recipient in `EMAIL_RECIPIENT`, its template in `render-email.ts`, a spec.
- **Links** to Tradeloom use `APP_URL` (required).

## Configuration

`APP_URL`, `SMTP_HOST`, `SMTP_PORT` (465: TLS from the start, else STARTTLS), `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM_ADDRESS` (a sender verified with the provider), plus `DATABASE_URL` and Redis. The service refuses to start without them. Development: `docker-compose.dev.yml`'s mail catcher (`mailpit`, SMTP on 4025, web UI on http://localhost:4026, any login), values in `.env.example`. Server: Brevo's relay (`smtp-relay.brevo.com`, 587).

## Development

```bash
# From tradeloom-platform/
docker compose -f docker-compose.dev.yml up -d mailpit
npm run start:notification:dev
```
