# Personal data register

Where Tradeloom keeps personal data, why, who sees it, how long and how it goes
(Standard Practice → Personal data; standard-practice-audit.md A8, 2026-12-28). Input for the
privacy policy and the processing agreement (billing.md B7, go-to-market.md M2). A change that
adds a column, log or outside service holding personal data updates this note in the same change.

## Retention periods

The operator sets them on the owner area's Shops screen (Data retention; `RetentionSettings`, one
row, tenant-service's; built 2026-12-28). Empty means kept for good. A saved change counts 24 hours
after saving (`RETENTION_CHANGE_DELAY_HOURS`), so the screen lists the shops it will delete in the
next 30 days before anything goes.

| Period | Counted from | What goes | Run by | Set at first |
|---|---|---|---|---|
| Rejected signup, days | the rejection (`Tenant.reviewedAt`) | the shop and its people (the whole tenant) | tenant-service `ShopRetentionWorker`, every 6 hours | never |
| Ended shop, months | when its plan ended (`Subscription.endedAt`) | the whole shop and all its data; its payments stay without it | the same | never |
| Closed trade-in request, months | paid or returned (`closedAt`) | the customer's personal fields and the shop's note | entity-service `TradeInRequestRetention`, every 6 hours | 3 months |
| Open trade-in request, months | its last change | the same | the same | never |

The operator's own shop is never deleted. Each delete repeats its condition, so a shop approved
or paying again meanwhile stays. When a shop's plan ends and a period is set, the ended email
names the day its data goes (`billing_access_ended`). Fixed in code: invitations go 7 days after
they expire (`EXPIRED_INVITE_KEPT_DAYS`, auth-service `TeamInviteCleanup`); the chat's periods
are the shop's own (below).

What a shop deletion leaves: the shop's Stripe customer at Stripe (its subscription already
ended), its files in Cloudinary (images, no personal data) and whatever was synced to its own
store; Redis jobs naming it find nothing and finish.

Two roles:

- **Tradeloom decides (controller)** for the people who use Tradeloom: a shop's team members,
  people signing up, and what billing needs about the shop.
- **The shop decides, Tradeloom processes for it (processor)** for the shop's own customers:
  trade-in customers, chat visitors and their contact forms. The processing agreement covers these.

## A person's own data

For the people Tradeloom decides about (team members, the owner): Settings → Profile → **Your data**
(built 2026-12-28; auth-service `MyAccountService`).

- **Download my data** (`GET /auth/me/data`): a JSON file with the account (email, names, role,
  owner or not, created, last sign-in, email confirmed), the shop's name, the sign-in sessions
  (created, expires) and the person's API tokens and connected apps (name, prefix, scopes, dates).
  Never a hash. It says what it leaves out: the shop's records, which belong to the shop and hold
  only the person's user id where they changed or approved something, and the emails sent to them
  (Tradeloom keeps no copy).
- **Delete my account** (`POST /auth/me/delete`, with the password): deletes the account as an
  admin removing the member would; sessions, tokens and links go with it, records keep only the
  id. Refused for the owner (the account goes with the shop: end the plan, then the ended-shop
  period above, or write to Tradeloom) and for the platform owner.
- Signed-in people only: API tokens are refused (403); the delete is rate-limited like the other
  password routes.

## In the database

| Data | Holds | Why | Who sees it | Kept | Goes by |
|---|---|---|---|---|---|
| `User` | email, first and last name, password hash, role, when the email was confirmed | Sign-in, team, emails to the shop | The person (Settings → Profile, Your data), the shop's admins (Team), the operator (Signups, Shops) | While the person is on the team and the shop is kept | The person deletes their account (not the owner), or an admin removes them (the row is deleted); the shop deleted (by hand, or by the rejected-signup and ended-shop periods) |
| `TeamInvite` | email, first and last name of the invited person | The invitation email and its link | The shop's admins | Until accepted or cancelled, or 7 days after it expired | Accepting or cancelling deletes it; `TeamInviteCleanup` deletes the expired ones |
| Demo shops (`Tenant.demoUntil` set; go-to-market.md M3) | the prospect's public website text (`ChatWebPage`, its facts), the operator's Try it conversations, and on hand-over the owner's email and name in a `TeamInvite` | Showing a prospect their own bot before they sign up | The operator (owner area → Demos) | Until `demoUntil` (30 days after it was made, or after the operator last pressed Keep 30 days from today; never more), or until the invitation is accepted (then it is the shop's own data, as above) | The operator deletes it (Demos → Delete), or tenant-service deletes it after `demoUntil` when no invitation is open (every 6 hours); the shop's rows go with it |
| A demo's link (`ChatDemoLink`, `ChatDemoInterest`, conversations in channel `demo_link`; go-to-market.md M3b) | I want this: the name, email, optional phone and message the person types; the questions they ask through the link (their own words). The link itself holds only a hash and when it was opened | Reaching the prospect who asked for the shop; following up on what they asked | The operator (the demo's Demo link card; each request is emailed to every active super admin) | With the demo (30 days, or its delete). On hand-over the link and the requests are deleted by chat-service's daily retention job; the conversations stay as the shop's own, under its `conversationDays` | The demo's delete (database cascade), the daily retention job after hand-over; at most 20 requests per demo. Logs carry `{ event, tenantId }` only |
| `RefreshToken`, `PasswordResetToken`, `EmailVerificationToken`, `ApiToken`, `OAuthAuthorizationCode` | a hash of the token, the user it belongs to | Sign-in, reset and confirm links, the content agent's access | Nobody (hashes); a person's own API tokens and connections in Settings | 7 days, 1 hour, 7 days, as chosen, minutes | Used, revoked or expired; the rows go with their user (reset links are marked used, refresh tokens deleted on sign-out) |
| `Tenant`, `BusinessProfile`, `ShopLocation` | the shop's name; its business email and phone, each location's email and phone (may be a person's) | The shop's records, the chat's facts, emails | The shop; the chat's visitors (what the shop publishes) | While the shop exists | The shop edits them; the shop deleted (as above) |
| `OperatorProfile` | Tradeloom's own company: legal name, organisation and VAT number, postal address, support email (a person's name, home address or mailbox if the company is a sole trader) | The signup page, the website, the footer and Reply-To of Tradeloom's own emails (docs/design/dashboard-redesign.md → Product values) | Anyone (`GET /company`, public by design) | While it is set | The operator edits or clears it (Owner → Billing → Company details); use the company's own address and a role mailbox (support@), never a private one |
| `TradeInRequest` | customer name, email, phone, street, postal code, city, the store's customer id, payout details (Swish number or bank account, encrypted with `FieldCipher`), a note to the customer | Buying the devices and paying for them | The shop's team | The closed and open trade-in periods above (3 months after closing at first) | Erased every 6 hours (`TradeInRequestRetention`: the fields and the shop's note set to null, `erasedAt` set); the shop can delete a request |
| `TradeInRequestDevice` | the devices, their condition answers and prices | The offer | The shop's team | With its request | Deleted with the request; nothing personal stays after erasing |
| `ChatConversation`, `ChatMessage` | what the visitor wrote and the bot's answers, thumbs, times | Answering, the shop reading its conversations, unanswered questions | The shop's admins (Conversations, Unanswered) | **The shop's choice of 30, 90 (default) or 180 days** after the last message, or after its lead's last status change | Deleted daily (`ChatRetentionWorker`); the shop deletes one on a visitor's request (Conversations → Delete) |
| `ChatLead` | the visitor's name, email, phone, question, the time that suits them, the agreed time, the location | The shop contacting the visitor, bookings | The shop's team (Leads) | With its conversation | Deleted with its conversation |
| `ChatChangeSet`, `ChatDraft` (content-agent.md 2f) | questions and answers and services the content agent drafted for the bot; no personal data by design (the connector's instructions forbid copying a visitor's name, email or phone from an unanswered question) | The shop approving changes to what the bot says | The shop's admins (Drafts → Chat) | While the shop exists, as the other change sets | Deleted with the shop |
| `ChatUsage`, `ChatMonth` | counts only | The allowance, statistics | The shop's admins, the operator | A year | Deleted daily after 12 months |
| `EmailMessage` | the kind of email, the record it is about, status; **no recipient, no text** | Send again, the record's email list | The shop's team | While the shop exists | Nothing personal to erase |
| `Subscription` | the Stripe customer and subscription ids | Billing | The shop's admins, the operator | While the shop exists | The shop deleted |
| `Payment`, `MessagePack` | amounts, dates, Stripe ids; no names | The operator's income, bookkeeping | The operator | `Payment` is kept when the shop is deleted (bookkeeping) | Nothing personal |
| `IntegrationLog`, sync tables | the catalogue's sync results | Debugging the store sync | The shop's admins | Until an admin clears old logs | Not personal data |

The local development database is a copy of the live data and may hold all of the above; it
is used for building and testing only (root CLAUDE.md → Live data vs the local copy).

## Outside the database

| Where | Holds | Kept |
|---|---|---|
| Redis: `email` queue jobs | the recipient's address and name, the email's text | Deleted once sent; a failed one after 7 days (`EMAIL_JOB_OPTIONS`) |
| Redis: `alert` queue jobs, the operator's alert emails (`ALERT_EMAIL`, docs/tech-debt/observability.md O2, O6) | service, queue, error text with addresses removed, tenant, record and correlation ids; no names, addresses or request data. The operator's own address only in the server's `.env` | Sent jobs 2 hours (one email per kind of error and hour), failed ones 7 days; the emails in the operator's mailbox |
| Browser error reports (`POST /client-errors`, a `browser_error` alert; dashboard-redesign.md gap 4) | the error's text cleaned twice (in the browser and the gateway: query strings, email addresses, ids and long numbers removed, web addresses cut to their path, 300 characters at most) and the screen's path (letters, digits, `-` and `_` only; ids, long numbers and anything else replaced); no tenant, user or request data. The gateway's log line holds only the kind and path | As the `alert` queue above |
| Redis: other queues | record ids, catalogue data; no personal data | Completed jobs a day, failed sync jobs until cleared |
| Service logs (Docker) | no personal data (rule 8: error messages through `getErrorMessage`, events as ids and counts) | Rotated, 3 × 10 MB per container |
| Caddy | no access log is written | — |
| The gateway's rate limits (the hosted connector passes its caller's address on) | the caller's IP address, in memory | One minute |
| Database dumps on the server | everything in the database | 14 days (`/var/backups/tradeloom`): erased or deleted data stays in them that long |
| Hostinger's backups of the server | the whole server | The two latest weekly copies: up to about three weeks |
| The visitor's browser (the widget) | the conversation id and the conversation so far, in `sessionStorage`; no cookies | Until the tab closes or the visitor starts a new conversation |
| The team member's browser (the dashboard) | sign-in tokens and the shop id in `localStorage`; no cookies | Until signing out |

## Outside services (processors)

| Service | Gets | Why |
|---|---|---|
| Hostinger | everything (the server and its backups) | Hosting |
| Anthropic (Claude API) | the chat visitor's messages and the conversation so far, with the shop's facts; never the contact form's fields | The chat's answers |
| Brevo (SMTP) | each email's recipient, name and text | Sending the emails |
| Stripe | the shop's name and the paying admin's email; card and invoice details entered at Stripe | Payments |
| Shopify (the shop's own store) | nothing personal from Tradeloom; the store sends a trade-in customer's details and, when signed in, their customer id | The trade-in page on the store |
| Cloudinary | product and page images; no personal data | Images |
| The shop's own online store (Shopify or WooCommerce; only when the shop switches on product questions, chatbot.md § 11) | the words the bot searches for, taken from a visitor's product question (a product type and model; the bot is told to search with product words, never a name or contact detail); nothing is kept by Tradeloom beyond the conversation as today | Product questions in the chat |
| The app a shop's person connects as the content agent (Claude or another MCP app, through the connector; the shop's own choice and account) | what its tools read: the shop's records and, for admins of a shop with `chat`, the text of the questions visitors asked that the bot could not answer (`chat_unanswered_questions`: the words only, no conversation, lead or contact form; since 2026-12-30) | The shop keeping its content and its bot's answers up to date |

Each service's own retention and location go into the processing agreement from its current
terms (to check when B7 is written).

## Gaps

Recorded in root CLAUDE.md → Known Debt → Personal data register.

1. **Fixed 2026-12-28:** ended shops and rejected signups, the trade-in note and open requests, and
   expired invitations now have periods (Retention periods above). Still open: **the periods are
   empty until the operator sets them**, and the trade-in period may change with the shop's
   accountant (bookkeeping, trade-in.md → open question 2).
2. **A deleted shop's Cloudinary files stay** (product and page images, no personal data): nothing
   removes its folder yet.
3. **Fixed 2026-12-28:** a person gets and deletes their own data in the app (A person's own
   data above). Still open: the owner's account goes only with the shop (ending the plan, then the
   ended-shop period, or the operator by hand); a chat visitor or trade-in customer asks the shop,
   which deletes a conversation or request (Tradeloom is the shop's processor there).
