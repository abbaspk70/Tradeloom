# The dashboard's languages

Noted 2026-12-29 (Known Debt → Dashboard language). Status: **step 1 built 2026-12-29**, step 2 built 2026-12-29 (2a the Chat screens, 2b Settings), step 3 built 2026-12-29 (Tradeloom's emails to the shop), step 4 built 2026-12-29 (error codes), step 5a built 2026-12-29 (Entities), step 5b built 2026-12-29 (Pages), step 5c built 2026-12-29 (Services), step 5d built 2026-12-29 (Drafts), step 6a built 2026-12-29 (Trade-in, Connect Claude), step 6b built 2026-12-29 (Integrations: connections and syncs), step 6c built 2026-12-29 (field mappings, target settings), step 6d built 2026-12-29 (collection rules, synced collections, Menu Sync, unused files): every step built, live 2026-12-30 (3448fa1).

## Problem

What a shop's customers see is already Swedish: the chat widget follows the chat's language,
the emails to visitors and the public website are Swedish. Everything the shop's own people
see is English only: the dashboard (154 screen files, about 31,000 lines, `<html lang="en">`,
no translation library), Tradeloom's own emails to the shop (sign-up, confirm, invitations,
password reset, usage, weekly summary, trial and payment emails) and the API's error
messages. The first market is Swedish shops.

## Approach

- **Texts in message files, one per language**, never in the screens: a screen names a
  message (`chat.leads.title`), the file holds the words. A new language later is one more
  file to translate, without touching a screen.
- **Swedish and English from the start.** Taking the texts out of the screens is the work;
  the English texts already exist, so the English file costs almost nothing. Swedish is the
  default for a Swedish shop; each person can switch in their profile.
- **Keys name the meaning, not the English words** (`leads.empty`, not `noNewLeads`), so
  rewording one language never touches another.
- **Each language is written for its readers**, from the meaning (the key, a note where it
  is not clear, the screen), not translated word for word from English. The glossary below
  fixes the product's terms in every language.
- **Library**: likely next-intl (checked against the dependency rules: exact version, at
  least two weeks old, maintained, `npm audit`).

## Rules from day one

- Whole sentences with placeholders ("{count} new leads"), never sentences glued from pieces.
- Plurals through the library (1 förfrågan, 2 förfrågningar), never `+ 's'`.
- Dates, times, numbers and prices formatted for the reader's language, through
  `shop-time.ts` and the money helpers, never by hand.
- Tradeloom's emails to the shop and the API's error messages use the same message files:
  the API returns a code beside its English message; the screen shows the code's text.
- Room on screen for longer words (German and Finnish run longer than Swedish).
- Right-to-left languages (Arabic) need the layout mirrored: not planned.

## Glossary

[glossary.md](glossary.md), approved 2026-12-29.

One table of the product's terms in English and Swedish (e.g. lead, service type, service,
option, entity, page, trade-in, hand-off, allowance, knowledge, conversation), with a line
on what each means. English terms that are unclear or used for two things are fixed here
too, and reworded while their screens are moved, not in a separate pass first.

## Steps

1. Groundwork: the library, a language per person, the glossary; sign-up, login, confirm and
   reset pages, the dashboard frame (sidebar, banners, checklists). **Built 2026-12-29**:
   `use-intl` 4.16.2 (next-intl's core, from the same author; next-intl itself also pulls in
   native build tools for its text extractor, which we do not need: every screen is a client
   component), messages in `tradeloom-frontend/src/i18n/messages/` (how: frontend CLAUDE.md →
   Languages), `User.language` (migration `20261229190000_user_language`, set in Settings →
   Profile → Language, null "as my browser"); without a choice the browser's language, else
   Swedish; a Svenska | English switch on the pages before sign-in. Moved: sign-in, signup,
   forgot and reset password, confirm email, accept invitation, the frame, sidebar, billing
   banner, setup checklists, dashboard, Profile card. Not moved: the consent page for Claude
   (`/connect-claude`) and the rest of Settings (step 2); the API's messages stay English
   (step 4).
2. The screens a Chat or Chat Pro shop uses: Chat (all tabs), Leads, Conversations,
   Unanswered questions, Settings (business profile, locations, team, billing, emails).
   **2a built 2026-12-29**: every Chat tab (Settings, Look, On your website, Knowledge with
   the chat-only services, the questions, the pages' FAQ and the web pages, Try it, Usage),
   Leads, Conversations and Unanswered questions; numbers, months and dates in the reader's
   language (`useLocaleTag`). Left for step 4: the field errors of the Zod contracts
   (`fieldErrors`), the server's reasons for skipped web pages, and the chat-only services'
   CSV file (its column names stay English, the import also reads them in Swedish; its row
   errors). The chat's own language (Settings → Language of the buttons and notes) is the
   widget's and stays separate from the dashboard's. Shared pieces moved with it: `Pagination`
   (so every paginated list shows "Visar 1–50 av …" already) and `CardHeader` (its buttons
   never wrap: Swedish labels are longer). **2b built 2026-12-29**: every Settings tab
   (Business profile, Locations, Emails, Content guidelines, Image storage, Team, Billing,
   Profile with Your data, Security, API tokens or Connected apps). The billing texts
   (`billing-text.ts`) return message keys and values like the banner; the emails' placeholder
   descriptions are messages (`email-placeholders.ts`, one test checks every placeholder has
   one in every language); `TEAM_ROLE_LABELS` left the contracts (the roles' names are
   messages). Still English there: the email texts themselves (Tradeloom's default texts are
   Swedish already, visitor-facing) and the API's error messages (step 4); the trade-in
   request's email list keeps its English kind names until the Trade-in screens move.
3. Tradeloom's own emails to the shop, in the shop's language (as the visitor emails are).
   **Built 2026-12-29**: every email Tradeloom sends as itself (password reset, invitation,
   the signup emails, confirm email, chat usage and weekly summary, the billing emails) in
   Swedish and English. Each email goes in **its recipient's language** (`User.language`,
   Settings → Profile), else the shop's (its business profile's language), else Swedish
   (decided 2026-12-29, answering the open question below): every admin gets the usage and
   billing emails in their own language. An invitation goes in the shop's language (the
   person has no account yet); the owner's language is the signup page's (stored as
   `User.language`, so later emails and screens follow it). The producers put the language
   in the job (`EmailJob.language`, optional: a job without it, also one queued before this,
   gets the shop's). The texts live in notification-service, one file per language
   (`templates/tradeloom-en.ts`, `tradeloom-sv.ts`, with the sentences values are built
   from; a spec checks both have every email with the same placeholders): the backend
   cannot read the frontend's message files, and an email is a whole text with
   placeholders, not screen labels. The emails to customers and visitors stay the shop's
   own texts (Settings → E-postmallar).
4. Error messages: codes from the API, texts in the message files. **Built 2026-12-29**:
   every error a moved screen can meet has a code. The catalogue is `API_ERRORS`
   (`packages/contracts/src/api-errors.contracts.ts`: code → the English message, `{name}`
   for its values); a service throws `new NotFoundException(apiError('leadNotFound'))` (or
   with values, `apiError('chatKeyLimit', { max })`), `RpcExceptionsFilter` and the gateway's
   `MicroserviceErrorsFilter` pass `code` and `values` on, so the response is
   `{ statusCode, message, error, code?, values? }`: the English message stays for every
   client that reads it (the connector, scripts, logs). The dashboard shows a known code's
   text in the reader's language (`apiErrors.<code>` in the message files, `errorText` in
   `src/lib/api/error-text.ts`); an unknown or missing code shows the API's message as
   before; a 5xx shows "Något gick fel hos oss (ref …)", a rate limit a general sentence.
   Coded: the gateway's guards (sign-in, roles, the plan's features, API tokens, the
   tenant), auth-service (sign-in, signup, tokens, passwords, confirm email, team and
   invitations, Your data), billing-service's shop side (Settings → Billing), locations,
   Settings → Emails, image storage and every Chat screen, Prisma's 409 and 404. The
   checks a form runs in the browser (Zod) use Zod's own Swedish or English messages
   (`z.config`, `I18nProvider`); the web pages' skip reasons carry a code
   (`CHAT_WEB_PAGE_SKIP_CODES`). Still English: the catalogue, integration, owner-area,
   OAuth and delete-impact errors (their screens move in steps 5 and 6, and get codes then);
   ~~the gateway's validation messages and the custom messages in the contracts' schemas
   ("Each question once")~~ (fixed 2026-12-30: every schema's own message is a key of
   `CONTRACT_MESSAGES`, English for the API and the connector; the dashboard shows
   `contractMessages.<key>` in the reader's language, in a form's checks (`fieldErrors`)
   and in a 400's field errors (`errorText`); Zod's built-in ones by `z.config`); ~~the
   chat-only services' CSV row errors~~ (fixed 2026-12-30: `readSimpleServiceCsv` returns
   problem keys with the row and the file's column, `chat.simpleServices.import.problems`); ~~an import's row errors from the server~~ (fixed 2026-12-30: built from `IMPORT_MESSAGES` with `importMessage`, the same English for the API; the import drawer, the attribute import and trade-in's base prices show them through `importErrorText`, which also translates the record kind, an inner error and an API error a row carries); ~~drafts' stored warnings and failure reasons~~ (fixed 2026-12-30: built from `DRAFT_MESSAGES` with `draftMessage`, the same English stored and read by the connector; the Drafts screens show them through `draftText`, also those stored before, since their text is the template's); the widget's errors (the visitor never sees an API
   message).
5. The catalogue screens (Chat Pro): entities, pages, services, service types. In four parts:
   5a Entities, 5b Pages, 5c Services and service types, 5d Drafts. **5a built 2026-12-29**:
   the shared pieces (Modal, SearchableSelect, ImageInput, FaqEditor, the editor's toolbar),
   the import and export drawer (`record` names the rows; the CSV's headers stay English in
   every language, since files move between shops and the imports read them, and the screen
   shows each column's name beside its header; a file's problems are `CsvFileError`s with a
   key and values, shown through `useCsvErrorText`), the delete question
   (`useConfirmDeleteWithImpact()`), and the Entities screens with types, variants and
   attributes. entity-service's errors carry codes, and so do every delete's refusals:
   `deleteInUse` (`refuseDeleteInUse(count, lookup, by)`, named kinds) and
   `deleteNeedsCascade`. Still English after 5a: the trade-in and entity-draft errors (their
   screens move later) and an import's row errors from the server.
   **5b built 2026-12-29**: the Pages screen (tree, details, form, the drawer for pages), Page
   types and Page groups; node-service's page, type and group errors carry codes (the content
   drafts' errors move with 5d).
   **5c built 2026-12-29**: Services (table, filters, bulk edit, rename, generate, the form),
   Coverage, Service types (with the placeholders' explanations) and Custom fields; the
   availability and custom field labels come from hooks (`usePartAvailability`,
   `useCustomFieldLabels`); the service and service type CSV helpers throw `CsvFileError`s
   naming the row. service-service's errors carry codes, except the service drafts' (5d).
   Still English after 5c: a custom field value's problems (the 400 on save and an import's
   row errors) and the campaign price problem in an import's row errors (shared with the
   drafts' checks, which return them as text).
   **5d built 2026-12-29**: the Drafts list and the page, service, entity and trade-in change
   sets with the draft editor; the change sets' own errors carry codes in all four draft
   services (not found, not pending, changed since opened, decided, prices not allowed).
   Still English after 5d, by design: what the content agent writes (titles, summaries) and
   what the server stores with a draft as text, read by the connector too: its warnings, the
   reason a draft failed, and the draft checks' problems (a 400 listing them); the store's
   own words in a collection rule (`tag`, `equals`).
6. The rest a shop sees, in four parts (noted 2026-12-29, when the Trade-in screens turned
   out to be in no step): 6a Trade-in (base prices, questions, pages, requests, preview) and
   the Connect Claude consent page; 6b the Integrations list, connections and syncs; 6c
   mappings and target settings; 6d collection rules, Menu Sync and the store's files. The owner area (the
   operator only) stays English.
   **6a built 2026-12-29**: the Trade-in screens (requests and the request, questions and
   the question form, base prices with the CSV import, pages, preview) and the Connect
   Claude consent page; the trade-in questions' and requests' errors carry codes (question
   not found, key taken, answers not on the question, priced sizes, request not found,
   device not in the request, no email, final prices missing, way back missing). Still
   English after 6a, by design: the problems the store's app proxy gets back (the store's
   form shows them) and the trade-in price checks' problem lists (shared with the trade-in
   drafts, read by the connector); the page templates' examples are the shop's own text.
   **6b built 2026-12-29**: the Integrations hub (its tabs, connections and the connection
   form with the platforms' credential fields, sync jobs, logs, queues, Manual sync, Manual
   unsync) and the Shopify connection's frame with its Sales channels tab; Target settings
   moved to 6c with the template check on the same tab. The sync results are worded from
   their counts on the screen; integration-service's errors on these screens carry codes
   (connection not found or already there, the shop domain, missing credentials, a
   switched-off connection, sync job, synced record, queue and job not found, what Manual
   unsync cannot delete). Still English after 6b, by design: the integration log's messages
   and a failed job's reason (written by the sync, read when debugging), queue names, and the
   store's own words (target types such as `metaobject`, platform names).
   **6c built 2026-12-29**: field mappings (the list, the form with its rows, the
   not-yet-mapped list, the page type filter and the preview) and the Shopify connection's
   Target settings tab with the template check; record kinds and store targets (product,
   metaobject, collection, menu, file) are named in the reader's language on these screens
   (`useIntegrationLabels`). Errors coded: field mappings, a row and a target setting not
   found, the preview's connection not found. Still English after 6c, by design: the field
   names and conversions integration-service lists (Tradeloom's source fields, the store's
   fields such as Product Type, the conversions and their descriptions), the preview's
   per-field errors and notes, and why the theme's templates cannot be listed (the
   server's reason; the sentence around it is translated).
   **6d built 2026-12-29**: the Shopify connection's other tabs: collection rules (rules by
   type and rules for one collection, their lists and forms; the conditions' store fields
   and comparisons in Shopify's Swedish words, `collection-rule-options.ts`), synced
   collections with publishing, Menu Sync with its preview, and unused files. Menu Sync's
   result and the publish counts are worded from their numbers on the screen; the rule
   errors carry codes (rules by type and rules for a collection not found, the collection
   of new rules not found). Still English after 6d, by design: Shopify's own answers when
   a publish or a file deletion fails, a menu item's type from Shopify (`COLLECTION`), and
   the rules' raw JSON on the rule cards. Step 6 done; the owner area stays English.

Each step: the screens moved, checked in a browser in both languages, no English left in
the Swedish screens of that step.

## Open

- ~~Whether a person's language or the shop's decides the emails to the shop.~~ The
  person's, else the shop's (step 3, 2026-12-29).
- ~~Noted 2026-12-30: the language choice is hard to find once signed in. It is only in
  Settings → Profile → Language (and above the sign-in pages); the user did not find it.~~
  Built 2026-12-30: a Svenska | English switch in the sidebar's foot, under Sign out (and
  at the foot of the phone menu), saved to the person's profile like Settings → Profile
  (`SidebarLanguage.tsx`).
- A shop-wide default language (for people who have not chosen one): today the browser's,
  then Swedish. Add one if shops ask for it.
