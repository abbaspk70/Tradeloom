# Emails (draft, 2026-12-08)

Status: **draft for approval**, nothing built. Provider: Brevo, chosen 2026-12-08 ([trade-in.md](trade-in.md) → Emails). Covers the trade-in emails and the password reset (Known Debt in the root `CLAUDE.md`).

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

- `checked` sends nothing: it is the shop's own step before the final price.
- **"Notify the customer"** is a checkbox next to the status in the request window, ticked by default. A shop that corrects a status by mistake unticks it, so the customer gets no wrong email.
- **Each status email is sent once per request.** The request records when each was sent (`TradeInRequestEmail`: request, kind, sentAt, or an error). Moving a status back and forth does not send it again; the request window shows what was sent and when, and a failed one with "Send again".
- The shop's alert carries no personal data beyond the number, the devices and the total; the details are in Tradeloom (link to the request).

## How it is sent

- **One `email` queue (BullMQ).** The service that makes the change queues the email **after its transaction commits**, as with sync events: entity-service for the trade-in emails, auth-service for the password reset. A failing provider never fails the request or the status change; the job retries (`DEFAULT_JOB_OPTIONS`).
- **One worker, in tenant-service.** It owns the business profile, which the emails need: the shop's name, its e-mail address (the alert's recipient and the Reply-To), its website and its language. The worker renders the email and sends it through SMTP (nodemailer; host, port, user, key and sender address from config, refused at start when missing). No new TCP dependency.
- **The job carries the data to fill in, not the rendered email**, and its `tenantId`, `correlationId` (`runInJobContext`) and the kind. Templates are code: HTML and plain text, one per kind and language (`sv-SE` first, `en-GB` from the same keys).
- **Personal data in Redis.** Jobs hold an e-mail address and a name: completed jobs are removed at once (`removeOnComplete: true`), failed ones after 7 days (not kept forever as sync jobs are). Brevo keeps its own sending logs (covered by its DPA; check its retention setting).
- **Sender:** "PhoneNeed" `<no-reply@phoneneed.se>` (the shop picks the address), Reply-To the business profile's e-mail, so a customer's reply reaches the shop.
- **Not in the emails:** payout details (bank account, Swish number). The customer gets only the method ("Swish").

**Password reset sender.** The reset is Tradeloom's own email, not the shop's. Tradeloom has no domain of its own yet (only `tradeloom.srv1136771.hstgr.cloud`), so until it has one the reset is sent from the same Brevo account and address, signed "Tradeloom". It needs a page the link opens: `/reset-password?token=…` in the frontend (missing today; the reset API exists). Text in English, as Tradeloom's screens are.

## Texts (sv-SE, for the shop to approve)

Placeholders in braces are filled by Tradeloom. Every email ends with the shop's footer: `PhoneNeed · phoneneed.se · support@phoneneed.se · 0736350983` (from the business profile).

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

(`{n}`: the shop's own number, to decide; or leave out the sentence.)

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

The request's note is the shop's own today. For 4b a second field **"Note to the customer"** is proposed (shown in the email), so the internal note stays internal.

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

### 7. Password reset (English, Tradeloom)

**Subject:** Reset your Tradeloom password

> Someone asked to reset the password of your Tradeloom account ({email}).
>
> Reset it here: {link} — the link works once, for 1 hour.
>
> If it was not you, ignore this email; your password stays as it is.

## Steps (after approval)

1. The mail module (SMTP, config), the `email` queue and its worker in tenant-service; templates and their tests (rendering, escaping, plain text).
2. Trade-in emails 1–2 on new requests; 3–6 with "notify the customer", `TradeInRequestEmail`, the request window showing what was sent; the "note to the customer" field.
3. Password reset: the email and the `/reset-password` page.
4. Tested on the throwaway stack against a mail catcher (no real sending); then on the server with the shop's Brevo SMTP key, one test request to the shop's own address before customers get any.

**Needs from the shop:** approval of the texts (and `{n}` in email 3); the Brevo account, DNS records and sending address (repair-page-data.md item 21).
