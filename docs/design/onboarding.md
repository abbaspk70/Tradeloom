# Onboarding: from signup to a working shop

**Status:** Decided 2026-12-27 (steps below) · OB1, OB2 and OB3 built and live 2026-12-27 (f8b0d39) · OB4, OB5 and the items under Still open wait

## Problem

A new shop's way in has gaps (noted 2026-12-27):

- After signing up, the owner hears nothing until the operator approves: no "we got your signup" email, and nobody checks that the email is real (only approval checks a signup; signup-approval.md).
- Only the Chat plans have a setup checklist on the dashboard (step 4c; since the redesign's step 4b the home's setup path, `components/home/SetupPath.tsx`); a shop with the catalog, a store connection or trade-in starts on an empty dashboard.
- A chat-only shop types its services one by one: no import.
- A shop that stops halfway through setup during its trial hears nothing.
- No help in the app and no public website, terms or privacy page (the last are B7's, billing.md).

## Steps

| Step | What | State |
|---|---|---|
| **OB1** | Signup received email and email verification | Built 2026-12-27 |
| **OB2** | Setup checklists for the catalog, the store connection and trade-in, next to the chat's | Built 2026-12-27 |
| **OB3** | CSV import for a chat-only shop's services (docs/design/chatbot.md step 4a) | Built 2026-12-27 |
| OB4 | Reminder emails while a trial's setup has stalled (one at day 3, one at day 10; never after the checklist is done) | Not started; needs payments on (B7) to matter |
| OB5 | Help in the app and a support contact | Not started; waits for the website and brand (B7) |

The signup rate limit per IP and approval on a confirmed email are built (2026-12-28, signup-approval.md § Approval on a confirmed email); approval stays by hand until B7 switches it off.

## Still open

Noted 2026-12-27, after OB1–OB3 went live:

1. **OB4, reminder emails for a stalled setup** (after B7): Tradeloom's own emails to the shop's admins at trial day 3 and day 10 while the dashboard's checklists are not done, naming the next step; none once they are done or the shop pays. Needs the checklist's "done" on the server: today the steps are computed in the frontend only (`setup-steps.ts`, `chat-setup.ts`), so OB4 moves that check to a backend that may read the counts (billing-service's clock sends it, the counts come from the services that own them; no new TCP dependency: decide the route when built).
2. **OB5, help in the app and a support contact** (after the website and brand, B7): a help link per screen and a way to reach Tradeloom from the app; the operator's support address is not decided.
3. ~~**The trial waits for a confirmed email**~~: built 2026-12-28 (with approval by hand off, the shop opens and its trial starts when the owner confirms; signup-approval.md § Approval on a confirmed email).
4. ~~**An hourly signup limit per IP**~~: built 2026-12-28 (5 an hour, `SIGNUP_THROTTLE`).
5. **The Shops screen does not show whether the owner confirmed the email** (only Signups does). Add it if the operator needs it there.
6. **The checklists cannot be hidden by the shop**; a fresh shop on the full Tradeloom plan sees 17 steps on two cards. Revisit (merge the cards, or a Hide button) if shops find it long.
7. ~~**The services import never removes**~~: done 2026-12-27, see OB3 → Remove the services not in the file.
8. **A chat-only shop that moves up to the catalog** keeps its simple list unused; the one-time move into the catalog is not built (docs/design/chatbot.md step 4a).
9. **The setup agent (docs/design/chatbot.md L5) saves only where pages fall short and is repeatable** (decided 2027-01-02): the basics (hours, address, contacts) and the services pages cannot serve (prices not in the page's HTML, spread over many pages, or needed for leads and booking links); the rest stays with the web pages. Read my website again proposes only the differences for the owner to accept; a monthly check that emails the owner about differing prices comes later.

## OB3: a chat-only shop's services from a CSV file

### Decisions

- **Export CSV and Import CSV** on Chat → Knowledge → Your services and prices. The export's columns are the import's (Service, Category, Price, Price to, From price, Time, Description, Link; Swedish headers such as Tjänst, Kategori, Pris, Pris till, Frånpris, Tid also read; Category and Price to added 2026-12-27, docs/design/chatbot.md step 4a), so a shop exports, edits in a spreadsheet and imports again. A Swedish shop's file uses `;` and a decimal comma, like every CSV in Tradeloom.
- **Matched by name** (case and spacing ignored): a match is updated, the rest added. Nothing is removed unless asked (next point).
- **Remove the services not in the file** (added 2026-12-27): a checkbox in the import window, off by default (`removeMissing`); ticked, the file becomes the whole list. The dry run lists each service that would go as Removed (in red), the button says **Import and remove**, and the browser asks once more before anything is removed. The removed services and their bot facts go in the same transaction as the rest; they count against the 200-service limit before the new ones are added. Each row is the whole service: an empty cell clears that field, an empty From price is no.
- **Checked twice**: the screen reads the file with the API's own schema and lists errors by spreadsheet row before anything is sent; the server's **dry run** (`dryRun: true`) then shows each row as New, Changed or No change, and only **Import** writes.
- **All or nothing**: every row and its bot fact in one transaction (`chat_service` facts as for a single edit). A name twice in the file is a 400; more than the shop's plan gives (`Tenant.chatServices`: Chat 200, Chat Pro 2,000, since 2027-01-02) after the import is a 409.
- Route: `POST /api/chat/services/import` (admins, feature `chat`), `ImportChatSimpleServicesSchema`, `ChatSimpleServiceImportResultSchema`.

## OB2: a checklist for the rest of the plan

### Decisions

- **One more card on the dashboard, "Set up your shop"**, next to the chat's ("Get your chat working", step 4c). Admins only, hidden once every step is done (PhoneNeed: every step done, checked 2026-12-27), never shown for a chat-only plan.
- **Steps only for the plan's features**, under a heading each, numbered on across them; each step links to the screen where it is done and is ticked when its data is there (counts from the screens' own APIs; lists read with one row, the page total is the count):
  - (without the chat) **Business details**: the chat's checklist has this step otherwise.
  - **Catalog**: entity types, entities, service types, services, pages.
  - **Your store**: a store connection switched on; a mapping set; one record synced (the last two link to the connection's page).
  - **Trade-in**: questions, base prices (Trade-in opens a tab with `?tab=`), the first request from the store.
- Nothing is stored: a step is done by its data, so deleting the data shows it again. A shop cannot hide the card; it goes when the steps are done.
- **Frontend only**: `components/dashboard/` — `setup-steps.ts` (the steps, tested), `SetupChecklist` (shared with the chat's card), `ShopSetupCard` (reads the counts).

## OB1: signup received, email confirmed

### Decisions

- **`User.emailVerifiedAt`** (nullable): when the person proved the address. Set by the confirm link, by accepting an invitation (the invitation link came by email) and by a password reset (same). Existing users of approved shops are set to their `createdAt` by the migration; users of waiting or rejected shops stay unconfirmed.
- **The confirm link**: a single-use token, only its SHA-256 stored (`EmailVerificationToken`, one per user: a new one replaces the old), valid 7 days (a signup can wait that long for approval). `/verify-email?token=` (frontend) → `POST /auth/verify-email` (public, `PASSWORD_THROTTLE`): sets `emailVerifiedAt` and deletes the token in one transaction. A used, unknown or expired token is a 400.
- **Emails** (Tradeloom's own, English):
  - `signup_received` to the owner right after a signup that waits: the shop is waiting for approval, an email follows, and the confirm link.
  - `email_confirm`: the confirm link only. Sent after a signup approved at once (test stacks; B7), when the address is changed in the profile (it is unconfirmed again) and by **Send again**.
  - Both are queued after the signup committed; a failed queue is logged (`email_confirm_not_queued`) and never fails the signup.
- **Send again**: `POST /auth/verify-email/resend { email }`, public (a waiting owner cannot sign in), `PASSWORD_THROTTLE`, at most one email a minute per account, and the same answer whether or not the account exists or is already confirmed. Offered on the signup page's waiting message and on the dashboard's banner.
- **The operator sees it**: the Signups screen shows whether the owner's email is confirmed. Approval does not require it yet; at B7 the trial will (billing.md B7).
- **Signed-in people** with an unconfirmed address see a banner on the dashboard with Send again. Nothing is locked: approval by hand already checks every shop until B7.

### Ownership

auth-service owns users, so it owns the confirmation (`EmailVerificationService`). notification-service only delivers.

### Verification

- Unit: `email-verification.service.spec.ts` (create, confirm, expired, used, resend throttle, same answer), the email values in `render-email.spec.ts`, the signup, invitation and reset paths in their specs.
- OB3 removal: spec cases (only when asked, with facts, against the limit); throwaway stack: without the option nothing goes, the dry run lists the removals and writes nothing, the import makes the list the file with its facts, another shop's same-named service stays, a non-boolean option 400; the window: off by default, ticked shows Removed and Import and remove, asks first, then the notice.
- OB3: the import cases in `chat-simple-services.spec.ts`, `simple-service-csv.test.ts`; throwaway stack: dry run writes nothing, import adds with facts, a name in another case updates, an empty cell clears, 400 for a name twice / an http link / an unknown column / no rows, 409 over 200, 197 rows with facts in 290 ms, another shop untouched, Staff and a plan without chat 403; screens: errors by row, the dry run, Import, the notice and list, Export's columns.
- OB2: `setup-steps.test.ts`; throwaway stack: the Tradeloom plan shows both cards (11 steps in three groups), a step is ticked by its data, a step's link opens its tab, a Chat plan shows no shop card, a catalog-only plan asks for business details first.
- Throwaway stack: a signup that waits gets `signup_received` with a working link; the link confirms once, then 400; Send again within the minute sends nothing; the Signups screen shows confirmed; a profile email change makes it unconfirmed and sends `email_confirm`.
