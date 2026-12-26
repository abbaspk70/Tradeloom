# Emails (draft, 2026-12-08)

Status: all seven emails live since 2026-12-08 (the password reset checked on the server with the shop's own account). Provider: Brevo, chosen 2026-12-08 ([trade-in.md](trade-in.md) → Emails). Covers the trade-in emails and the password reset.

## Which emails

| # | Email | To | When | Sent |
|---|---|---|---|---|
| 1 | Request received | customer | a request arrives through the store | always |
| 2 | New request | the shop | the same | always |
| 3 | Device arrived | customer | status → `device_arrived` | if "notify the customer" is ticked |
| 4 | Final price | customer | status → `final_price` | if ticked |
| 5 | Paid | customer | status → `paid` | if ticked |
| 6 | Returned | customer | status → `returned` | if ticked |
| 7 | Password reset | a Tradeloom user | forgot-password | always |
| 8 | Team invitation | an invited person | an admin invites (Settings → Team) or sends again | always; Tradeloom's own, English ([team-members.md](team-members.md)) |

- `checked` sends nothing: it is the shop's own step before the final price.
- **"Notify the customer"** is a checkbox next to the status in the request window, ticked by default. A shop that corrects a status by mistake unticks it, so the customer gets no wrong email.
- **Each status email is sent once per request.** Moving a status back and forth does not send it again; the request window shows what was sent and when, and a failed one with "Send again" (both from notification-service, below).
- The shop's alert carries no personal data beyond the number, the devices and the total; the details are in Tradeloom (link to the request).

## How it is sent: notification-service (revised 2026-12-08)

Sending email is its own concern, so it gets its own service instead of joining tenant-service (tenants and the business profile) or the services that trigger emails. Its boundary:

| | notification-service (port 4008, TCP only) |
|---|---|
| **Owns** | Rendering and sending emails (the default texts, each shop's own texts `EmailTemplate`, the layout, SMTP), retries, the email log `EmailMessage`, and how long email data is kept |
| **Takes in** | Jobs on the `email` queue: `{ tenantId, kind, to, data, ref: { resourceType, resourceId }, onceKey? }`. One data type per kind (`EmailData` in `@app/shared`, `email/`, next to the queue's other types), so a producer that sends the wrong data fails the build |
| **Reads, never writes** | The tenant's `BusinessProfile` (name, e-mail, website, phone, locale) for the sender name, Reply-To, footer and language: a read like the reports' (root CLAUDE.md → Separation of concerns), declared here |
| **Answers (TCP, through the gateway)** | The emails of one record (`EMAIL_LIST_FOR`: kind, status, sentAt, error; for the request window), and "Send again" for a failed one (`EMAIL_RETRY`) |
| **Never** | Decides when an email is sent or to whom; knows what a trade-in status means; writes another domain's tables; is called by another service over TCP (producers only queue) |

**The producers decide; notification-service delivers.**
- entity-service (trade-in) queues emails 1–6, **after its transaction commits**: on a new request, and on a status change when "notify the customer" is ticked. It sends what the email shows (number, first name, devices, prices, payout method), never payout details.
- auth-service queues email 7 on forgot-password.
- A queued email never fails the change that queued it; the job retries (`DEFAULT_JOB_OPTIONS`, attempts and backoff).

**Once per request.** A status email carries `onceKey` (`trade_in_request:<id>:final_price`); `EmailMessage` is unique per tenant and `onceKey`, so a second one is skipped and logged. The trade-in code knows nothing about the log.

**`EmailMessage`** (tenant-scoped): kind, `ref` (resource type and id), `onceKey`, status (`queued`, `sent`, `failed`), sentAt, error, the provider's message id. **No recipient address and no email content**: the log holds no personal data, so the trade-in erasure after 3 months has nothing to reach here. Deleting a request leaves its log rows (ids only).

**Personal data in Redis.** A job holds an address, a name (and for the reset, the link): completed jobs are removed at once, failed ones after 7 days (not kept forever as sync jobs are); "Send again" works only within those 7 days. Brevo keeps its own sending logs (its DPA; check its retention setting).

**Texts** are the shop's to change (Settings → Emails, built 2026-12-08): per kind a subject and a plain-text body with placeholders (`EMAIL_PLACEHOLDERS` in `@tradeloom/contracts`, written `{name}`). Tradeloom's texts below are the defaults until the shop saves its own (`EmailTemplate`, one row per tenant and kind; "Reset to default" deletes it). The body's format: a blank line starts a paragraph, a `## ` line is a heading, lines starting `1.`, `2.` … a numbered list, a one-line `**…**` a bold paragraph; web addresses become links; `{devices}` gives one line per device. Tradeloom keeps the layout, the shop's name on top and the footer, renders HTML (every value escaped) and plain text from the same blocks, and refuses a placeholder the kind does not have (400 naming it). Admins save and reset; everyone can preview with example data and the shop's own details. Defaults are Swedish only so far (`en-GB` for the reset and later shops).

**Like every service:** `HealthController` (`GET /api/health` probes it), `CorrelationLogger`, `RpcExceptionsFilter`, `CorrelationInterceptor`; the worker restores the correlation id with `runInJobContext`; logs `{ event: 'email_sent' | 'email_failed', tenantId, kind, ref }`, never the address. SMTP host, port, user, key and sender address from config, refused at start when missing. The shared Dockerfile with `APP=notification-service`, a compose entry without a published port, and its own `CLAUDE.md` stating this boundary.

**Sender:** "PhoneNeed" `<no-reply@phoneneed.se>` (the shop picks the address), Reply-To the business profile's e-mail, so a customer's reply reaches the shop. **Not in the emails:** payout details (bank account, Swish number); the customer gets only the method ("Swish").

**Password reset sender.** The reset is Tradeloom's own email, not the shop's. Tradeloom has no domain of its own yet (only `tradeloom.srv1136771.hstgr.cloud`), so until it has one the reset is sent from the same Brevo account and address, signed "Tradeloom". The link opens `/reset-password?token=…` in the frontend. Text in English, as Tradeloom's screens are.

## Texts (sv-SE, for the shop to approve)

The defaults; the shop can change them in Settings → Emails at any time. Placeholders in braces are filled by Tradeloom. Every email ends with the shop's footer: `PhoneNeed · phoneneed.se · support@phoneneed.se · 0736350983` (from the business profile).

### 1. Request received (customer)

**Subject:** Vi har tagit emot din förfrågan #{number}

> Hej {first_name}!
>
> Tack för att du vill sälja till oss. Här är din förfrågan:
>
> {device list: "iPhone 13, 128 GB – 1 850 kr" per line}
> **Prisförslag totalt: {offer_total}**
> Utbetalning: {payout_method}
>
> **Så går du vidare**
> 1. Vi skickar en förbetald fraktsedel till dig inom kort.
> 2. Säkerhetskopiera och återställ telefonen, logga ut från iCloud eller ditt Google-konto och stäng av Hitta min. Ta ur SIM-kort och minneskort.
> 3. Packa telefonen väl och lämna paketet hos ett ombud.
>
> När telefonen har kommit fram kontrollerar vi den och bekräftar slutpriset. Prisförslaget bygger på dina svar; stämmer skicket får du det föreslagna priset.
>
> Har du frågor? Svara på det här mejlet och ange förfrågan #{number}.

(Step 1 changes once the label is sent automatically; it states today's practice: the shop sends it by hand.)

### 2. New request (the shop)

**Subject:** Ny inbytesförfrågan #{number} – {device_count} enheter, {offer_total}

> {device list with offers}
> Utbetalning: {payout_method}
>
> Öppna förfrågan i Tradeloom: {link to Trade-in → Requests}
>
> Skicka fraktsedeln till kunden.

### 3. Device arrived

**Subject:** Din telefon har kommit fram – förfrågan #{number}

> Hej {first_name}!
>
> Vi har tagit emot {device names}. Nu kontrollerar vi skicket och hör av oss med slutpriset, oftast inom {n} arbetsdagar.

(`{n}`: **2**, decided by the shop 2026-12-08; it can change it in Settings → Emails.)

### 4. Final price

Two versions, chosen by Tradeloom:

**a. As offered — Subject:** Slutpriset är bekräftat – förfrågan #{number}

> Hej {first_name}!
>
> Vi har kontrollerat din telefon och skicket stämmer. Slutpriset är **{final_total}**. Vi betalar ut via {payout_method} inom 2 arbetsdagar.

**b. Lower than offered — Subject:** Nytt pris för din förfrågan #{number}

> Hej {first_name}!
>
> Vi har kontrollerat din telefon och skicket skiljer sig från svaren i förfrågan:
>
> {per device: name – offer → final price, and the shop's note if it wrote one for the customer}
> **Nytt pris totalt: {final_total}** (prisförslag {offer_total})
>
> Svara på det här mejlet och berätta om du godtar priset. Godtar du det betalar vi ut inom 2 arbetsdagar. Godtar du det inte får du tillbaka telefonen: hämta den kostnadsfritt i butiken, eller köp en returfraktsedel och skicka den till oss så skickar vi telefonen med den.

(Improvement 5 later replaces "svara på mejlet" with buttons "Godta {final_total}" / "Skicka tillbaka min telefon".)

The request's note is the shop's own. For 4b a second field **"Note to the customer"** (decided 2026-12-08) is shown in the email (`{customer_note}`; its paragraph goes when the field is empty), so the internal note stays internal.

### 5. Paid

**Subject:** Vi har betalat ut {final_total} – förfrågan #{number}

> Hej {first_name}!
>
> Vi har betalat ut **{final_total}** via {payout_method}. {store credit: "Ditt tillgodokvitto kommer i ett separat mejl från butiken." / bank: "Beroende på din bank kan det ta 1–2 bankdagar innan pengarna syns."}
>
> Tack för att du sålde till PhoneNeed!

### 6. Returned

**Subject:** Din telefon är på väg tillbaka – förfrågan #{number}

> Hej {first_name}!
>
> Vi har skickat tillbaka {device names} med returfraktsedeln du skickade. {in-store: "Din telefon finns att hämta i butiken: {address}." – the shop picks which version when setting the status}

Two versions (decided 2026-12-08): **by post** with the customer's return label, and **collected in the shop**, free. The request window asks which when the status is set to Returned (`returnMethod`); the pickup email gives the shop's first active location (`{shop_address}`).

### 7. Password reset (English, Tradeloom)

**Subject:** Reset your Tradeloom password

> Someone asked to reset the password of your Tradeloom account ({email}).
>
> Reset it here: {reset_link}
>
> The link works once, for 1 hour.
>
> If it was not you, ignore this email; your password stays as it is.

## Steps (after approval)

1. notification-service: the service with its boundary (`CLAUDE.md`), the `email` queue and its worker, SMTP, `EmailMessage`, the email contracts, templates and their tests (rendering, escaping, plain text, once per key). **Built 2026-12-08** with the templates of emails 1–2 (draft texts): 35 unit tests; run locally against the mail catcher (both emails delivered with sender name, Reply-To and footer; a second once-only email skipped; another tenant sees no log rows; a failed attempt logged with its error, kept `queued` and delivered by the retry once the catcher was back). Not deployed: the server's `.env` needs `SMTP_*` first (`docs/deploy.md`). The gateway endpoints for the request window come with step 2.
2. Trade-in emails 1–2 on new requests; 3–6 with "notify the customer" (once per request through `onceKey`), the request window showing what was sent; the "note to the customer" field. **Emails 1–2 built 2026-12-08:** `TradeInRequestService.create` queues both after the request is saved (`onceKey` `trade_in_request:<id>:received` / `:alert`; a queue that cannot be reached is logged, never fails the customer's request); `GET /emails?resourceType=trade_in_request&resourceId=` and `POST /emails/:id/retry` (gateway `email.controller.ts`, `EmailListQuerySchema`); the request window's **Emails** section (sent with time, waiting with the last error, failed with "Send again"). Checked on the throwaway stack with a mail catcher: 16 API checks (confirmation sent with offer and payout method and no payout details; the alert failed without a shop address, then sent again once the business profile had one, from the shop's name; a second request sending both with Reply-To the shop; another tenant sees none and gets 404 on Send again; a sent email 409; unknown record type and bad id 400) and the window in a browser. **Emails 3–6 built 2026-12-08** (the shop decided: 2 working days, a note to the customer, the two return versions): six kinds (`trade_in_device_arrived`, `trade_in_final_price_confirmed` / `_lower` (lower when the final total is under the offer), `trade_in_paid`, `trade_in_returned_post` / `_pickup`), each with its default text and editable in Settings → Emails. `TradeInRequestService.update` queues one after the status is saved when `notifyCustomer` is set and the status changes to one of `TRADE_IN_NOTIFY_STATUSES`, once per request and status (`onceKey` `trade_in_request:<id>:<status>`); it refuses before writing when the email could not be right (no address left, a device without a final price for final price or paid, no return method for returned). The request window: **Notify the customer** (ticked by default, only when the new status emails), the return method for Returned, **Note to the customer**; the emails list looks again every 4 s while one waits. Checked on the throwaway stack: 19 API checks (no email without the box; arrival naming the device; no second email after moving back and forth; final price refused without prices and nothing saved; the lower version with offer → final, the note and both totals; paid; the confirmed version; returned refused without a method, the pickup email with the location's address, the post version; five emails listed for one request; another tenant 404; bad flag 400) and the window in a browser.
   **Editable texts built 2026-12-08** (Settings → Emails, see Texts above): `EmailTemplateService` (list, save, reset, preview; the worker sends the tenant's text or the default), `GET /email-templates`, `PUT|DELETE /email-templates/:kind` (admins), `POST /email-templates/:kind/preview`. Checked on the throwaway stack: 16 API checks (defaults listed; unknown placeholder, kind, key and empty subject 400; preview filled with example data and the shop; a saved text sent to the customer with layout and footer kept while the alert stayed default; another tenant sees only defaults and its reset touches only its own; after reset the default is sent again), a plain user reads and previews but gets 401 on save and reset, and the tab in a browser (unknown placeholder warned with Save disabled, a placeholder inserted at the cursor, preview, save, reset). New kinds (3–7) get their placeholders and defaults when they are built.
3. Password reset: the email and the `/reset-password` page. **Built 2026-12-08:** auth-service queues `password_reset` on forgot-password (one email a minute per account; same answer for unknown addresses and when the queue cannot be reached); notification-service sends it as Tradeloom (`templates/tradeloom.ts`, not editable by shops); the page reads the token once and drops it from the address bar, asks for the password twice, and offers a new link when the token is expired or used. auth-service now needs Redis (compose). Checked on the throwaway stack with a mail catcher: one email from Tradeloom with the link, the same answer for an unknown address, a second request within a minute sending nothing, the token gone from the address bar, a mismatch refused in the page, the password changed, the new password signing in and the old one refused (401), a used link refused with a way to ask again, a link without a token explained.
4. Tested on the throwaway stack against a mail catcher (no real sending); then on the server with the shop's Brevo SMTP key, one test request to the shop's own address before customers get any. **Live 2026-12-08:** the server updated to `d3a4968` (Brevo relay, login `c74b18001@smtp-brevo.com`, sender `support@phoneneed.se`); a test request through the sell page sent both emails (log `sent`, no errors) and the shop received them. Every new trade-in request now emails the customer and the shop.

**Needs from the shop:** approval of the texts (and `{n}` in email 3); the Brevo account, DNS records and sending address (repair-page-data.md item 21).

**Open (noted 2026-12-26): the sender for a second shop.** Every email goes through one SMTP account (phoneneed.se's Brevo) from one address (`SMTP_FROM_ADDRESS`, today `support@phoneneed.se`); only the sender name (the shop's name), Reply-To, footer and texts are per shop. A second shop's customers would get "ShopB <support@phoneneed.se>" through phoneneed.se's account, and Tradeloom's own emails (password reset, signup review) also come from phoneneed.se. Needed before a second shop uses trade-in or the chat's emails, and it waits for Tradeloom's own domain. Proposed: Tradeloom's own Brevo account and a sending domain of its own (e.g. `mail.<domain>`, SPF and DKIM); by default every shop sends as "<shop name> <no-reply@mail.<domain>>" with Reply-To the shop's e-mail (nothing for the shop to set up); optionally a shop verifies its own domain in that account (its DNS records) and gets its own address (a per-shop sender column, used only once verified), which is how phoneneed.se keeps `support@phoneneed.se`. A shop's own SMTP account is not planned (credentials to seal, a second way to fail).
