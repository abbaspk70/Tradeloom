# tradeloom-frontend — CLAUDE.md

## Overview

Next.js 16 frontend for Tradeloom, the multi-tenant SaaS platform. Uses the App Router with two route groups: `(auth)` for public pages and `(dashboard)` for authenticated pages. All API calls go to the API Gateway at `NEXT_PUBLIC_API_URL`.

## Tech Stack

- **Next.js 16** with App Router
- **React 19**
- **Tailwind CSS 4**
- **TypeScript 5**

## Development

```bash
npm run dev       # Start dev server (port 4010)
npm run build     # Production build
npm run lint      # ESLint
npm run test      # Vitest: unit tests of pure helpers (and the UI rules check)
npm run test:screens  # Playwright + axe: the gallery, the frame and new screens (e2e/; the fake API in e2e/fake-api.ts), against the running :4010 server or one it starts
```

### Tests

Vitest (`vitest.config.mts`) tests pure helpers only, no components: `*.test.ts` next to the helper, `@/` resolves to `src/`. A new or changed helper that parses or formats data (CSV, custom field cells, trees) gets a test. CSV files are written with `generateCSV(headers, rows, await businessProfileApi.csvSeparator(token))` (`;` for a Swedish shop, which Swedish Excel splits on) and `downloadCSV` (UTF-8 byte order mark, so Excel keeps å, ä and ö) and read with `parseCSV` (`src/lib/csv.ts`: quoted line breaks, byte order mark, CRLF, semicolon files from Swedish Excel), never by splitting on `\n` or `,`.

Helpers that need a browser (DOM) put `// @vitest-environment jsdom` at the top of their test (`safe-html.test.ts`).

Screen tests (Playwright, `playwright.config.ts`, `e2e/*.spec.ts`): the component gallery and every new or moved screen, in light and dark, Swedish and English, desktop and phone, each checked with axe (WCAG 2.1 AA) and failing on a console error (a CSP violation is one). Locally they use the installed Chrome and the server on :4010 (`npm run dev`, or a production build with `npm run build && npm run start` to see the real CSP); in the Images workflow Playwright's Chromium and a production build. Measure an overlay after its opening animation (`gallery.spec.ts`).

### UI rules

New and moved screens follow [docs/design/ui-rules.md](../docs/design/ui-rules.md), built from `src/components/ui` (shadcn/ui on `radix-ui`, kebab-case files imported one by one, `cn` from `src/lib/cn.ts`; the gallery at `/dev/ui`) on the theme in `packages/brand/theme.css` (imported by `globals.css`; Instrument Sans as `font-sans`, old screens keep Arial on `body`). Dark mode only on moved screens: their addresses are in `THEMED_SCREENS` (`src/lib/theme.ts`), `ThemeProvider` (`src/components/theme/`, next-themes with the CSP nonce, and the `Toaster`) forces every other screen light. The old shared pieces are in `src/components/legacy` (imported from `@/components/legacy`) until no screen uses them. The rules: components from `components/ui` only, theme colour names only (light and dark), the type scale, one form pattern, `DataTable` lists with their state in the address, statuses as badges with words, Radix overlays, the empty, loading and error states, and the wording rules. `src/lib/ui-rules.test.ts` counts raw `<input>`/`<select>`/`<textarea>`, `<table>`, `<button>`, `fixed inset-0` overlays (outside `components/ui`) and palette, white, black or arbitrary colour classes (everywhere) in every file, against `ui-rules.exceptions.json` (the old screens' counts): more fails, and fewer fails until the entry is lowered or removed in the same change. Never add an entry or raise a count.

### Stored HTML

HTML that comes from data (a page's `descriptionHtml`, a service type's template, anything imported, synced or written by the content agent) is rendered only through `safeHtml(html)` (`src/lib/safe-html.ts`, DOMPurify): `dangerouslySetInnerHTML={{ __html: safeHtml(x) }}`, never the raw value. It keeps formatting, links and images and removes scripts, event handlers, `javascript:` links, frames, forms and styles. The data itself is stored as it came (the store gets what the shop wrote).

### Security headers

`src/proxy.ts` sends the pages' Content-Security-Policy with a new nonce per request (built by `src/lib/content-security-policy.ts`, tested); `next.config.ts` sends the other security headers on every response (root CLAUDE.md → Standard Practice). Scripts run only with the nonce (`'strict-dynamic'`, no `'unsafe-inline'`): Next.js puts it on its own scripts, and the root layout reads it (`headers()`, which makes **every page dynamic**: a page built in advance would have no nonce and its scripts would be blocked) and passes it on through `NonceContext` (`useNonce()`) for markup a page writes itself. Never add an inline `<script>`, an `on…=` attribute or a `javascript:` link; a script tag a page writes (the chat preview's) takes `useNonce()`. A page that loads from a new host (a script, an API, an upload address, a frame) needs it added to the policy, or the browser refuses it; images may come from any `https:` address; style elements need the nonce too (`style-src 'self' 'nonce-…'`; a library injecting one gets `useNonce()`, as the editor's `injectNonce` and the Select's viewport; Radix's dialogs and sheets lock scrolling with a style element that takes the nonce from `get-nonce`, set by `NonceProvider`; the development server allows inline styles, so only a production build (`npm run build && npm run start`) shows a missing nonce), while style attributes stay allowed (`style-src-attr 'unsafe-inline'`: React's `style={…}` cannot carry one); never add a `<style>` without the nonce. Zod runs `jitless` (`src/instrumentation-client.ts`): its `new Function` probe would be reported as a violation on every page. The development server also allows `'unsafe-eval'` and websockets (hot reload). The dashboard cannot be framed (`frame-ancestors 'none'`); the chat preview's sandboxed srcdoc frame inherits the policy, so its `/chat-widget.js` tag carries the nonce. Files in `public/` get no CSP (the proxy's matcher skips them).

### Languages

The dashboard is in Swedish and English (docs/design/languages.md; terms in docs/design/glossary.md), with `use-intl` (next-intl's core: every screen is a client component). Every text a screen shows is a message in `src/i18n/messages/<language>.json`, never in the component: `const t = useTranslations('namespace')`, then `t('key')`, `t('key', { count })` (ICU: `{count, plural, one {…} other {…}}`), `t.rich('key', { link: (chunks) => <Link…>{chunks}</Link> })` for markup. Keys name the meaning (`auth.login.forgotPassword`), never the English words; the product's name is written `{brand}` (filled with `BRAND_NAME` from `@tradeloom/brand` once, `withBrand` in `src/i18n/messages.ts`; `messages.test.ts` fails on the name written out), and code uses `BRAND_NAME`; English (`en.json`) is the type of every file, so `tsc` fails on a key it lacks, and `messages.test.ts` fails when another language lacks a key or has other placeholders or tags. A helper that produced display text returns message keys and values instead (`billingBanner`, the setup steps' `text`). Numbers, prices and dates follow the reader's language (`UI_LOCALE_TAGS`, `formatAmount(amount, currency, locale)`), on the shop's clock. The language: the person's choice (`User.language`, Settings → Profile or Svenska | English in the menu's foot, `FrameLanguage.tsx`; both save the profile), else the browser's (Accept-Language), else Swedish; the cookie `tl_lang` carries it to the server, which renders `<html lang>` and passes that language's messages (root layout, `I18nProvider`); the sign-in pages have a Svenska | English switch. Moved so far: the sign-in pages, signup, the dashboard frame and sidebar, the billing banner, the setup checklists, the dashboard (step 1; restyled as the home in redesign step 4b) and the Profile card (step 1), every Chat screen with Leads, Conversations and Unanswered questions (step 2a), every Settings tab (step 2b; `billing-text.ts` returns message keys and values, `email-placeholders.ts` names each placeholder's message, tested), the shared ui pieces (Modal, SearchableSelect, ImageInput, FaqEditor, the editor's toolbar), the import and export drawer (`record`: `entity` | `page` | `service` names the rows, `importExport.records.<record>`; the CSV's headers stay English, the screen shows each column's name), the Entities screens with types, variants and attributes (step 5a) the Pages screens with page types and groups (step 5b) the Services screens with coverage, service types and custom fields (step 5c; availability and custom field labels from `usePartAvailability` and `useCustomFieldLabels`) and the Drafts screens (step 5d; `SetStatusBadge`, `DraftStatusBadge`; the summaries return counts, `tradeInTotals`, `newServiceCount`), the Trade-in screens and the Connect Claude consent page (step 6a; `trade-in-request.ts`'s `formToUpdate` returns a problem key, `formatKr(amount, localeTag)`, `REQUEST_STATUSES`/`RETURN_METHODS` lists with their words in `tradeIn.status`/`tradeIn.returnMethod`), the Integrations hub with connections, sync jobs, logs, queues, Manual sync and unsync, and the Shopify connection's frame and Sales channels (step 6b; record kinds, sync statuses and a platform's credential fields in `integrations.resourceTypes` / `syncStatus` / `credentials.<provider>.<key>`, a value the messages lack shown as it is; sync results worded from their counts, never the API's `message`), field mappings and the Target settings tab with the template check (step 6c; record kinds and store targets through `useIntegrationLabels()` in `components/integrations/use-integration-labels.ts`; field names and conversions from integration-service stay as sent), and the Shopify connection's other tabs: collection rules, synced collections, Menu Sync, unused files (step 6d; a rule condition's store fields, comparisons and source fields in `collection-rule-options.ts`). Only the owner area (`/owner/*`, `/signups`) stays English. Numbers and dates on a moved screen use `useLocaleTag()` (`src/i18n/use-locale-tag.ts`), never a fixed `'sv-SE'` or the browser's default. A value with braces in it (a placeholder list such as `{entity_slug}`) is passed as a value, since braces in a message are ICU arguments. API errors: an `ApiError` carries the API's `code` and `values` when it sent one (`API_ERRORS` in contracts), and its `message` is already the code's text in the reader's language (`errorText`, `src/lib/api/error-text.ts`; texts in `apiErrors.<code>`, the translator set by `I18nProvider`); test for a situation with `err.code === '…'`, never by matching the message (the login page's `confirmEmailFirst`). Errors without a code (screens not moved yet) show the API's English message. Zod's own messages in the forms follow the language (`z.config`, `I18nProvider`).

## Source Structure

```
src/
  app/
    layout.tsx                  # Root layout — wraps all pages
    page.tsx                    # Root redirect → /login or /dashboard
    globals.css                 # Global Tailwind styles
    (auth)/                     # Public routes — no auth required. Moved (step 4a, light and dark, THEMED_SCREENS): layout.tsx is the shell (the product's name, LanguageSwitch, CompanyFooter, QueryProvider); each page an AuthCard or, for a result, an AuthNotice (components/auth/AuthCard.tsx); forms from components/auth/auth-forms.ts (form schemas with their messages from useAuthFormMessages, toSignupRequest, signupErrorStep; tested); screen tests e2e/auth.spec.ts
      login/page.tsx            # ?next= (a path on this site only, safeNextPath in src/lib/next-path.ts) is where a successful login goes
      signup/page.tsx           # Three steps (SignupSteps): the plan (SignupPlanStep: the offered plans from GET /plans as cards, prices in the reader's language; components/auth/signup-plan.ts, tested; ?plan= chooses one, anything else Tradeloom), the person (NewPasswordFields: the length rule at the field), the company's name (no address of its own: the API makes it); an API error goes back to its step's field (a taken email to the account step)
      forgot-password/page.tsx
      verify-email/page.tsx     # The confirm email's link (?token=, docs/design/onboarding.md OB1): confirms at once, token dropped from the address bar; a failed link offers Send again (components/auth/ResendConfirmation)
      reset-password/page.tsx   # The reset email's link (?token=): token read once and dropped from the address bar, new password twice
      connect-claude/page.tsx   # The hosted connector's consent page (OAuth, from /authorize): not signed in → /login?next=…; app name, the scopes the shop's plan has a use for (`scopesForPlan`; each draft scope optional; prices unticked by default and only with services, `toggleScope` from contracts), Allow/Deny → POST /oauth/authorize → back to Claude
      prova/page.tsx            # A demo's page from an emailed link (go-to-market.md → M3b; noindex, THEMED_SCREENS): components/demo-link/DemoLinkScreen — the secret from the address's fragment (useDemoSecret, useSyncExternalStore), the chat in the shop's name, logo, colour and greeting with its suggested questions, three months free then the cheapest offered plan's price (demo-link.ts, tested), how it works, the pages it read, I want this in a Dialog; a link that no longer works (`demoLinkNotFound`) or an address without the secret says so; reads in use-demo-link.ts. Screen tests e2e/demo-link.spec.ts
      accept-invite/page.tsx    # A team invitation's link (?token=): shop and name shown (lookup), password twice, then signed in (AuthContext.acceptInvite)
    (dashboard)/                # Protected routes — requires auth
      layout.tsx                # Dashboard shell: QueryProvider and the frame (components/frame/AppFrame), LockedScreen on a screen the plan lacks; error.tsx reports a broken screen and offers Try again; for admins the billing banner (components/layout/BillingBanner: a trial's days left, a failed payment, an ended plan → Settings → Billing; lib/billing-banner.ts, tested)
      dashboard/page.tsx        # The home (step 4b, THEMED_SCREENS; docs/design/dashboard-redesign.md → Foundations 6): its state from components/home/home-state.ts (tested): setting up → SetupPath (the chat's steps from chat-setup.ts, the current one open, Testa boten); running → WaitingLeads (new leads with Ring, Mejla, Markera kontaktad), UnansweredCard, MonthCard and the open steps (SetupChecklist); contact-only → the leads; no chat → shortcuts from the menu. Reads in components/home/use-home-data.ts (TanStack Query; timeAgo in time-ago.ts, tested). Staff see the leads only. For admins with the catalog, a store or trade-in also ShopSetupCard (components/dashboard/setup-steps.ts, tested; docs/design/onboarding.md OB2). EmailConfirmBanner on top. Screen tests e2e/home.spec.ts
      entities/page.tsx         # Entity tree management
      entity-types/page.tsx
      entity-attributes/page.tsx # Export CSV / Import CSV of attributes and their values (adds only)
      entity-variants/page.tsx
      nodes/page.tsx            # Node tree management (tree items carry NODE_TREE_COLUMNS only; details, edit and export load whole nodes)
      node-types/page.tsx
      node-groups/page.tsx
      services/page.tsx
      services/coverage/page.tsx  # Service coverage: entities per top-level entity and service type, pages without services, entity list by gap
      service-templates/page.tsx   # "Service Types" on screen (the route and API keep "templates"); the SEO and description placeholders include the shop's attributes ({attribute.<key>}), unknown placeholders warned
      custom-fields/page.tsx    # Custom field definitions (repair types and repairs)
      chat/page.tsx             # Chatbot (admins, feature chat; docs/design/chatbot.md; redesign step 4e): components/chat/ChatScreen — the tabs in the address (?tab=, useListState; a tab once opened stays mounted, so unsaved changes survive switching); reads and changes in use-chat.ts (TanStack Query, keys under 'chat'). Moved (part 1): Settings (ChatSettingsTab on the form pattern, chat-settings-form.ts tested, checked by SaveChatSettingsSchema through withContract; usage this month on top with UsageMeter; the service page link with placeholders; the trade-in page link, only with `trade_in`; Product questions (Off / Shopify / WooCommerce, the store among the Allowed websites); Email the visitor a confirmation, linking to /settings?tab=emails; useLeaveGuard while unsaved), On your website (the line, Step by step: ChatInstallGuide, the steps per website builder (Shopify, WordPress or WooCommerce with WPCode, Wix, Squarespace, someone else) chosen in a Select; keys in a Table, Revoke through an AlertDialog), Try it (a live log), Usage (the twelve months as a Table, cards on a phone, what each column counts), Look (part 2: ChatLookTab on the form pattern, lookFormSchema in chat-look.ts tested; name, line under it, logo through ImageField, colour, corner and distances, button text and icon, greeting, suggested questions, the greeting bubble's delay, pages without the chat; its own save, PUT /chat/settings/look; the real widget as a live preview in a sandboxed iframe, `data-preview`, computer or phone; the cards are ChatSection, shared with Settings). Knowledge (part 3: ChatKnowledgeTab: facts per kind the plan gives, a kind written on the tab linking to its card, Rebuild; ChatPriceListCard (chatbot.md L6, above the services): the price list from a link, its address, state as a badge, last read and applied counts, the problem (a file's rows through the import dialog's useCsvProblemText), Read now, Apply and remove for a held read, Change address, Remove link; useChatPriceList reads again every 3 s while a read waits, then the services and counts; ChatSimpleServicesCard: a chat-only shop's own services and prices, grouped by category (without one last, as Other), prices as from / range / after a look (chat-simple-service.ts: simpleServiceData, simplePrice, byCategory, simpleServiceFormSchema: the typed prices first, then SaveChatSimpleServiceSchema; tested), add and edit in a Dialog, Export CSV and Import CSV (ChatSimpleServicesImportDialog: errors by row, the server's dry run as badges, then Import; "Also remove the services that are not in the file" off by default, asked again in an AlertDialog; the file chosen through a button; simple-service-csv.ts tested); ChatQuestionsCard: the shop's own questions and answers in a Dialog (chat-question-form.ts, checked by SaveChatQuestionSchema, tested), and Questions visitors often ask in the chat's language, one click opens Add (chat-question-starters.ts, tested); ChatSharedFaqCard (catalog or trade-in): the service types' and trade-in pages' FAQ entries, each used by the bot or left out with its placeholders, as badges (chat-shared-faq.ts, tested; the rule is chatFaqLeftOutBy from contracts); ChatWebPagesCard: the shop's web pages, added by address or sitemap, ticked, read again, removed, each state a badge; useChatWebPages reads the list again every 3 s while a page waits and the counts once it is read; chat-web-page.ts tested; every remove through ConfirmRemove, a read that fails through LoadFailed (both in components/ui, shared with Settings); on a phone a row's state and buttons go under it); `/chat` and the pages under it are in THEMED_SCREENS. `?tab=usage` opens a tab (the usage email links there). Screen tests e2e/chat.spec.ts (fixtures shared with the home in e2e/chat-fixtures.ts)
      chat/leads/page.tsx       # Leads (Staff and Admins, feature chat; chatbot.md § 9; moved in redesign step 4c, THEMED_SCREENS): components/leads/LeadsScreen — a DataTable with its state in the address (leads-list.ts, tested: ?status= new|contacted|booked|closed|all, ?locationId= for a shop with several locations, ?page=, ?lead= the open lead), LeadSheet beside it (contact buttons, the conversation via ConversationMessages, status buttons, LeadBookingForm: Confirm booking / Change booking on the form pattern, lead-booking.ts tested); reads and changes in use-leads.ts (TanStack Query; useSetLeadStatus is the home's too): a change invalidates every 'leads' query and sends LEADS_CHANGED_EVENT, so the home, the list and the menu's count update together. The lead email links to ?lead=<id>. Screen tests e2e/leads.spec.ts
      chat/conversations/page.tsx # Conversations (admins; moved in redesign step 4d, THEMED_SCREENS): components/conversations/ConversationsScreen — a DataTable with its state in the address (conversations-list.ts, tested: ?filter= all|not_answered|handed_off|disliked, ?search= (sent 300 ms after typing, replacing the address entry), ?page=, ?conversation= the open one); ConversationSheet beside it (messages via ConversationMessages, why the form was shown, its lead with a link to Leads, Delete for a visitor's privacy request through an AlertDialog); reads and the delete in use-conversations.ts (a delete invalidates 'conversations', 'unanswered' and 'leads' and sends LEADS_CHANGED_EVENT). Screen tests e2e/conversations.spec.ts
      chat/unanswered/page.tsx  # Unanswered questions (admins; step 4d): components/unanswered/UnansweredScreen — groups most asked first as cards (useUnansweredQuestions from components/home/use-home-data.ts), each question a link to ?conversation=<id>, which opens the same ConversationSheet; Add an answer → /chat?tab=knowledge
      trade-in/page.tsx         # `?tab=questions` (any tab id) opens that tab. Trade-in: Requests (the store's sale baskets), Questions (with the rounding step), Base prices (per device, CSV export/import), Pages (templates, shared FAQ, a device's own texts), Preview (a device's offer)
      settings/page.tsx         # Settings (redesign step 4f, every tab; in THEMED_SCREENS): components/settings/SettingsScreen — the tab in the address (?tab=, useListState; `?tab=emails`, any tab id; a tab the person may not see, or an unknown one, opens Business); on a computer the tabs as a list beside the page in two groups (the shop's, then "Your account"), on a phone a Select above it; a tab once opened stays mounted. The shop's tabs, read-only for Staff (`can(viewer, 'settings.edit')`; the gateway lets only admins change them): Business (BusinessTab, part 2: business-form.ts checked by SaveBusinessProfileSchema), Locations (LocationsTab, part 2: the list with ▲▼ and Inactive as a badge, the form in a Sheet with one row per day, location-form.ts: a day's first period edited and further ones kept, a day closing before it opens shown on its row; remove through ConfirmRemove), Content guidelines (ContentGuidelinesTab, part 2: guidelines-form.ts), each with SaveBar (Save, the unsaved note, or why Staff only read) and its reads in use-shop-settings.ts (TanStack Query; a change refreshes the home's chat checklist, and the locations Leads; useLocations moved here from Leads); helpers tested in shop-settings-forms.test.ts; Emails (EmailTemplatesTab, part 3: the email from a Select with Default or Own text as a badge, the form checked by SaveEmailTemplateSchema and refusing placeholders the email lacks as one types (emailFormSchema in email-placeholders.ts), each placeholder listed with what it becomes and added at the cursor on a click (insertPlaceholder), leaving unsaved changes and Reset to default asked in an AlertDialog, Preview for everyone in a sandboxed frame), Image storage (ImageStorageTab, part 3: a checkbox list and Delete asked in an AlertDialog, 100 per request; Staff see the list only), Team (TeamTab, admins only: members in a Table with the role as a Select, the owner fixed; invitations with Expired as a badge, Send again, Cancel through ConfirmRemove; Invite in a Dialog, team-form.ts tested; use-team.ts), Billing (BillingTab, admins only: the plan and what it pays, Choose a plan → Stripe Checkout, Change plan asked in an AlertDialog, Manage billing → Stripe's portal; the yearly toggle names the months free only when every plan saves the same (billing-text.ts yearlyFreeMonths); Extra chat messages: Buy 1,000 messages → a one-time Stripe Checkout, back with `&pack=done`; Stripe sends the admin back to `?tab=billing`, after paying `&checkout=done`, read once by SettingsScreen, and useBilling (use-billing.ts) reads again every 2 s until afterStripe says confirmed; billing-text.ts tested; docs/design/billing.md § 7); then "Your account": Profile (ProfileTab: name and email checked by UpdateProfileSchema, saved then AuthContext.refreshUser; language and light / dark / system; Your data: download, delete one's own account with the password), Security (SecurityTab: changePasswordFormSchema from auth-forms.ts), API tokens (admins: the shop's tokens, ApiTokensTab, part 3: a Table with the state as a badge, Revoke through ConfirmRemove, New token in a Dialog on the form pattern, api-token-form.ts, then the token once with Copy) or Connected apps (Staff: their own tokens and Claude connections, `ApiTokensTab mine`). Part 3's reads and changes in use-settings-tools.ts; api-token-form.ts and email-placeholders.ts tested. Screen tests e2e/settings.spec.ts
      content-drafts/page.tsx   # "Drafts": change sets the content agent drafted, Pages | Services (?kind=services) | Entities (?kind=entities) | Trade-in (?kind=trade-in) | Chat (?kind=chat, admins), only the kinds the plan has (a chat-only shop's first is Chat), by status (pending first), paginated
      content-drafts/chat/[id]/page.tsx  # One chat set: each question, service or web page, new, changed or removed, its fields now → drafted (plain text), warnings, changed since drafting; admins untick, Approve / Reject
      content-drafts/entities/[id]/page.tsx  # One entity set: new entities with parent path, type, image and attribute values (new ones marked); changes to existing ones (image, alt text, each attribute's values now → drafted); warnings; admins untick, Approve / Reject
      content-drafts/trade-in/[id]/page.tsx  # One trade-in set: per device each size now → new (tradeInTotals), a device's own page texts or the templates now → drafted (plain text, the FAQ as two lists), warnings, changed since drafting; admins untick, Approve / Reject
      content-drafts/services/[id]/page.tsx  # One service set: totals (new services, price changes; service-draft-summary.ts) and warnings first, a table per kind (new services, services, types, options), field now → drafted with percent; admins untick, edit a draft (Edit draft) and Approve / Reject
      content-drafts/[id]/page.tsx  # One change set: its drafts by kind (collapsible sections), one line each opened for details, a page's collection rules on its line; numbers are the apply order; admins untick drafts to leave them out, edit a page change (Edit draft), Approve / Reject
      integrations/
        page.tsx                # Integration hub
        shopify/
          [connectionId]/       # Per-connection Shopify settings

  components/
    frame/                      # The dashboard frame (docs/design/dashboard-redesign.md → Order, step 3): AppFrame (skip link, sidebar on a computer, header with the shop's name and PhoneBar on a phone: three daily items and Mer, a Sheet with the whole menu and FrameFoot),
                                # FrameMenu (the groups from src/lib/menu.ts: daily work, what the bot and the store know, your web shop, the owner area; a catalog's setup pages under their item while it is open; counts; locked items), FrameFoot (Settings, the person and tenantName, FrameLanguage, Sign out, CompanyFooter),
                                # use-frame-data.ts (the viewer, the offered plans for admins, the counts through TanStack Query: every 60 s, on navigation and on LEADS_CHANGED_EVENT), LockedScreen (gap 6), FrameNotice (the one-line new-menu note), ErrorReporter (window errors and rejections → POST /client-errors, src/lib/error-report.ts, tested).
                                # Who sees what: `can(viewer, action)` (src/lib/permissions.ts, tested), mirroring the gateway's roles and plan features; buildMenu (src/lib/menu.ts, tested) asks it. A new screen goes into the menu definition as an item or a setup page of one, never a new group; a new role or rule into permissions.ts and on the gateway.
    layout/                     # BillingBanner.tsx (for admins: a trial's days left, a failed payment, an ended plan). The owner area's screens (SUPER_ADMIN, the Tradeloom group of the menu): Signups (/owner/signups: approve new shops,
                                # docs/design/signup-approval.md; "Change plan"; /signups redirects there), Shops (/owner/shops: every shop, its plan, state and own deal, filters by approval and billing state, Change plan; below it RetentionSettingsCard: the retention periods and the shops they delete in the next 30 days, components/owner/retention-form.ts tested, docs/design/personal-data.md;
                                # components/owner/owner-labels.ts, tested; ShopPlanModal shared by both: the plan, Free given by Tradeloom, the own deal: messages, features, prices on the plan, note) and Plans (/owner/plans: plans in order ▲▼, edit or new plan with prices in kr and €,
                                # delete an unused one, Earlier prices: shops paying an old price, Move them with the notice of Billing settings (components/owner/price-moves.ts, tested), Billing settings; components/owner/plan-form.ts and lib/plan-prices.ts, tested; docs/design/billing.md)
                                # and Billing (/owner/billing: income per month with refunds taken off, each month now, failed payments, cancellations, who pays what; components/owner/billing-overview.ts, tested).
                                # Demos (/owner/demos and /owner/demos/[demoId], in THEMED_SCREENS, on the new components, English; docs/design/go-to-market.md → M3): components/owner/demos — DemosScreen (the list with each demo's state, New demo in a Dialog), DemoScreen (what the bot read, Try it as ChatTryTab with the demo's `ask`, Hand over in a Dialog with the offered plans, Keep 30 days from today (POST /owner/demos/:id/extend), Delete through ConfirmRemove, DemoServicesCard (option C: Prices, the demo's own services by Import CSV, the shared ChatSimpleServicesImportDialog given the demo's importer; Export CSV), and DemoLinkCard (M3b): Make link with the address shown once and Copy, Switch off, the questions offered on the page, the I want this requests, what was asked through the link); demo-form.ts (tested), use-demos.ts, demosApi in lib/api/owner.ts. Screen tests e2e/demos.spec.ts
                                # A screen the shop's plan lacks opens as LockedScreen (the dashboard layout, `featuresOfPath` in src/lib/plan-features.ts: screen → features, any of them, tested); the dashboard and Drafts leave out what the plan lacks.
                                # A new screen of a feature goes into SCREEN_FEATURES.
                                # The signup page shows "waiting for approval" when /auth/signup answers { status: 'pending' } (no session), or "opens as soon as you confirm your email" with waitsFor 'email', with Send again for the confirm link;
                                # the login page offers Send again when sign-in answers "Confirm your email first", and the confirm page says the shop is open (shopOpened).
                                # Plans → Billing settings has Approve signups by hand (off only with card payments on); the Signups screen notes when it is off.
                                # The dashboard shows EmailConfirmBanner (components/auth) while the person's emailVerifiedAt is null; the Signups screen shows whether the owner confirmed.
    ui/                         # The design system (docs/design/ui-rules.md → 1): shadcn/ui components on radix-ui, kebab-case (button, input, form, dialog, sheet, toast, …), thumbnail (a record's image in a list: a small Cloudinary version, the full address if refused; old screens import it from legacy) and two shared screen pieces: confirm-remove (ConfirmRemove: a Remove button asking in an AlertDialog, then a toast) and load-failed (LoadFailed: a read that failed, with Try again); the gallery is app/dev/ui
    legacy/                     # The old shared components, used by screens not yet moved (import from @/components/legacy)
      Button.tsx
      Card.tsx / CardHeader.tsx
      EmptyState.tsx
      Modal.tsx                 # Backdrop + close button, size prop: sm/md/lg/xl/2xl/3xl/4xl
      PageHeader.tsx
      SearchableSelect.tsx      # Filterable dropdown with search, clear button; onSearchChange = server-side search
      ImageInput.tsx            # An image field: upload or drop a file (straight to Cloudinary, imageApi.upload), paste an address, Remove
      Pagination.tsx            # "Showing 51–100 of 3,477" + Previous/Next for paginated endpoints (PageMeta)
      index.ts                  # Re-exports all ui components

    entities/                   # Entity feature components
      EntityForm.tsx
      EntityTreeView.tsx
      EntityDetails.tsx
      EntityImportModal.tsx
      EntityVariantManager.tsx

    nodes/                      # Node feature components
      NodeForm.tsx
      NodeTreeView.tsx
      NodeDetails.tsx
      NodeImportModal.tsx

    settings/                   # The Settings screen's tabs (see settings/page.tsx above)
    company/                    # Tradeloom's own company details (GET /company, useCompany: read once per page load): CompanyFooter (the company line and links to terms, privacy, processing agreement and support, under the sign-in pages and at the sidebar's foot), SignupTerms (above the signup button); company-links.ts (tested). Each part shows once it is set (owner area → Billing → Company details, owner/CompanyDetailsCard, company-form.ts tested)
    content-drafts/             # DraftRow.tsx: one draft in a line (name, where, its page's rules, warnings, outcome), opening to what it changes; DraftChangesEditor.tsx: an admin edits a draft's fields before approving (draft-edit.ts: field kinds and back to changes; saves only at the set's version shown, 409 reloads the set, Approve off while editing)
                                # (new page fields, change now → after, list before/after, rule; ids by the names in the draft's view); status labels.
                                # draft-groups.ts: drafts by kind, collection rules by their page, a rule in one line (tested).
                                # service-draft-summary.ts: a service draft's rows (now → drafted, price percent) and the set's price totals (tested).
                                # Agent texts are shown as plain text, never rendered as HTML
    trade-in/                   # QuestionsTab + QuestionFormModal (answers, where asked, percentages per entity: EntityChips, EntityPicker),
                                # BasePricesTab, PreviewTab (tradeInOffer from @tradeloom/contracts); question-form.ts and trade-in-csv.ts (tested);
                                # RequestsTab (paginated, status filter, search) + RequestModal (customer, payout, devices, final prices, status with "Notify the customer" and the return method, note to the customer, note, delete,
                                # RequestEmails: the request's emails from notification-service, "Send again" for a failed one, looks again every 4 s while one waits);
                                # trade-in-request.ts: labels and the form → update (tested);
                                # PagesTab: page templates + shared FAQ (FaqEditor from ui/, also on service types), a device's own texts and its page as the store gets it
    chat/                       # The Chat screen's tabs; lib/chat-snippet.ts builds the line a shop pastes (data-api only when the API is not at the site's /api; tested). chat-lead.ts: lead status tones (LEAD_STATUS_TONES), the reason's message key and contact links (tested); useLeadLabels (use-lead-labels.ts) gives the status and reason in the reader's language. BotReply shows a bot reply as the widget does (chat-reply-format.ts: paragraphs, lists, bold, links with short labels; tested), on Try it and in conversations. The widget itself is public/chat-widget.js (plain script, no build; its formatter follows the same rules, so a change to one is made in both)
    custom-fields/              # CustomFieldInputs (one input per field; a service shows its template's value as placeholder),
                                # custom-field-values.ts (form changes, CSV cells: lists joined with |), labels
    services/                   # Service feature components
      GenerateServiceModal.tsx
      ServiceFilters.tsx        # Search, template/entity/status filters, result count
      ServiceTable.tsx          # One page of services + pager
      CoverageEntityTable.tsx   # Coverage page: an entity's offered and missing service types and its pages
      ServiceForm.tsx           # Create/edit modal (owns its form state; mount with a key per service); option select for types with named options; tabs Basic Info, Description (its own description, RichTextEditor; empty sends its type's, "Start from the type's description" copies it with placeholders), SEO
      ServiceOptionsEditor.tsx  # A service type's options (rows ↔ API list); "+ Add options" names the unnamed one first
      RenameServicesModal.tsx   # "Rename services" on a service type: preview, optional slugs, apply
      service-csv.ts            # Import/export columns and CSV row mapping
      service-template-csv.ts   # Service type CSV export and import rows (the service types page)
      icons.tsx

    import-export/              # CSV import/export drawer shared by entities, nodes and services; ImageCopyFailures lists imported images whose copy to Cloudinary failed (Entities and Pages screens)
      ImportExportDrawer.tsx    # Drawer shell and tabs; re-exports the types
      ImportTab.tsx             # Upload, preview, import, result
      ExportTab.tsx             # Scope, columns (ColumnSelector.tsx), download
      cells.ts                  # How every import reads a cell: empty keeps, '-' (CLEAR_CELL) clears, yes/no also in Swedish
      import-rows.ts            # Entity and node CSV rows as their imports take them
      column-title.ts           # useColumnTitle: a column's and group's name on screen (importExport.columns / .groups); `ColumnDef.label` is the CSV header, English in every language
      csv-error-text.ts         # useCsvErrorText: a CsvFileError (cells.ts: a file's problem with its row) in the reader's language, else the error's message
      parse-csv-file.ts         # CSV text → rows keyed by column key (key, label or alias headers); spreadsheetRows: API row errors → spreadsheet rows (header is row 1)
      types.ts                  # ColumnDef, ImportResult, ImportExportDrawerProps

    entity-attributes/          # Attribute management; attribute-csv.ts (export and import rows, one per value; tested) and AttributeImportModal: Import CSV shows the server's dry run (new attributes and values, errors by spreadsheet row) and imports only from there
    integrations/               # Integration feature components; UnusedImageFiles is the Shopify connection's Unused Files tab (select, confirm, delete); TemplateCheck sits under its Target Configs (reads the store on a button, lists entries on another template); SyncTargetConfigList offers the published theme's templates as a select (`lib/theme-templates.ts`; typed name as fallback) and marks a suffix the theme lacks; settings/ImageStorageTab the same for unused Cloudinary images
      ConnectionForm.tsx
      ConnectionList.tsx
      CollectionRules.tsx           # Collection rule tab container
      CollectionRuleTemplateList.tsx
      CollectionRuleTemplateForm.tsx
      CollectionRuleOverrideList.tsx # Lists overrides with node name display
      CollectionRuleOverrideForm.tsx # Create/edit override with SearchableSelect + syncNow
      IntegrationLogList.tsx
      ManualSync.tsx                # Bulk sync by type (entity/node/service)
      ManualUnsync.tsx
      MappingConfigList.tsx
      MappingSetForm.tsx            # Mapping set settings, metadata loading, save
      FieldMappingEditor.tsx        # The set's field mappings (add/edit/remove rows)
      FieldMappingRow.tsx           # One mapping row + transformer config; LocalFieldMapping; choosing a store field applies its suggestion (withTargetField), the transformer list shows the fitting ones
      UnmappedTargetFields.tsx      # Store fields no row maps, required first, each with the source matched by name (matchSourceField, @tradeloom/contracts) and Add; a row added without a match has no source and Save waits for one
      MappingPreview.tsx            # The form's rows (saved or not) applied to one record by name, Previous/Next; values, errors (pending references) and notes (images not uploaded yet); marks a preview stale when rows change
      NodeTypeFilterPicker.tsx      # Node type filter chips of a node mapping set
      MenuSync.tsx                  # Menu sync form; "Preview and sync" shows MenuSyncPreview.tsx (added, removed, moved, renamed, reordered, left out) and syncs only from there
      QueueMonitor.tsx
      SalesChannelConfig.tsx
      SyncJobList.tsx
      SyncTargetConfigList.tsx
      SyncedCollectionList.tsx

  contexts/
    AuthContext.tsx              # JWT auth state, getToken(), login/logout, refreshUser() (reads /auth/me again after the profile changes)

  lib/
    api.ts                      # All API calls — fetchApi + per-domain API objects
    list-state.ts / use-list-state.ts # A list's state in the address (useListState: state, change, href; tested)
    form-contract.ts            # withContract: a form schema checked by the contract the gateway uses, its issues on their fields; addContractIssues for a form with its own check first (tested through chat-settings-form, chat-simple-service)
    use-leave-guard.ts          # useLeaveGuard(unsaved): the browser asks before a page with unsaved changes is left
    query/                      # TanStack Query: QueryProvider, tenantKey (keys start with the tenant), useTenantApi (tenantId and withToken for a screen's query hooks)

  types/
    index.ts                    # Shared TypeScript types
```

## Authentication

- Tokens are stored in `localStorage` under key `auth_tokens` (JSON: `{ accessToken, refreshToken, expiresIn }`)
- Tenant ID stored under `tenant_id`
- `AuthContext` provides `getToken()`, `login()`, `logout()`, `user`
- Auto refresh: `fetchApi` intercepts 401 responses and attempts token refresh via `/api/auth/refresh`
- All protected API calls pass `Authorization: Bearer <token>` and `x-tenant-id: <tenantId>` headers

## Shared Contracts (`@tradeloom/contracts`)

Request bodies sent to the API are typed from the backend's Zod schemas (npm workspace package `packages/contracts`):

```typescript
// src/types/index.ts
import type { z } from 'zod';
import type * as Contracts from '@tradeloom/contracts';
export type CreateEntityData = z.input<typeof Contracts.CreateEntitySchema>;
```

- Use `z.input` (what the client sends), not `z.infer` (after server-side transforms).
- API functions in `src/lib/api/` take these types — never re-declare request shapes inline.
- `next.config.ts` lists `@tradeloom/contracts` in `transpilePackages` (it ships TypeScript) and sets `turbopack.root` to the repo root.
- Response types are aliases of the response schemas in `@tradeloom/contracts` (`type Entity = Contracts.EntityResponse`), and every API function calls `fetchParsed(Contracts.XResponseSchema, ...)`, which parses the response in every environment and throws `ResponseContractError` (shown in the page's error banner) when it does not match. Never declare a response shape by hand; add a schema to the domain's `*.responses.ts` instead — see `docs/tech-debt/response-contracts.md`.
- Status unions (`SyncStatus`, `SyncJobStatus`, `LogLevel`) are derived from the contract constants the API validates against.

## API Layer (`src/lib/api/`)

One module per feature, all re-exported from `src/lib/api/index.ts`, so always import from `@/lib/api`:

```
client.ts            fetchApi (auth header, x-tenant-id, token refresh), fetchParsed (+ response check), ApiError, ResponseContractError
auth.ts              authApi (… verifyEmail, resendVerification: the confirm link)
entities.ts          entityApi, entityTypeApi, entityVariantApi, entityAttributeApi, entityAttributeValueApi (getForEntities: many entities' values, 100 ids per request)
nodes.ts             nodeApi, nodeTypeApi, nodeGroupApi
services.ts          serviceApi, serviceTemplateApi
custom-fields.ts     customFieldApi
trade-in.ts          tradeInApi (settings, questions, prices: getPrices / getAllPrices / savePrices / importPrices, device; pages: getPageTemplates / savePageTemplates / getPage / savePage; requests: getRequests / getRequest / updateRequest / deleteRequest)
connections.ts       externalConnectionApi, providerMetadataApi, resourceTypeApi
mappings.ts          mappingSetApi, fieldMappingApi, syncTargetConfigApi
sync.ts              syncResourceApi, syncJobApi, integrationLogApi, queueMonitorApi, manualSyncApi, manualUnsyncApi
collection-rules.ts  collectionRuleSetTemplateApi, collectionRuleOverrideApi
shopify.ts           shopifyApi (menu: getMenu, previewMenu, syncMenu; productCount)
business-profile.ts  businessProfileApi (get: null until saved, save)
locations.ts         locationApi (getAll, create, update, reorder, delete)
api-tokens.ts        apiTokenApi (getAll, create: returns the token once, revoke)
team.ts              teamApi (get, invite, resend, cancel, changeRole, remove; public: lookup, accept)
content.ts           contentDraftApi (page sets: getPage, getOne, approve with excluded draft ids, reject), serviceDraftApi (service sets, the same), entityDraftApi (entity sets, the same, no edit), tradeInDraftApi, chatDraftApi (the same), contentGuidelinesApi (get, save)
chat.ts              chatApi (settings, keys, knowledge summary and rebuild, questions, usage, tryMessage, leads: getLeads / getLead / updateLead / bookLead; getConversations / getConversation / deleteConversation / getUnanswered; getSimpleServices / createSimpleService / updateSimpleService / deleteSimpleService / importSimpleServices; getPriceList / savePriceList / readPriceList; getWebPages / addWebPages / addSitemap / setWebPageIncluded / readWebPage / deleteWebPage; getStatistics)
emails.ts            emailApi (getFor: a record's emails, retry: "Send again"), emailTemplateApi (getAll, save, reset, preview: Settings → Emails)
signups.ts           signupReviewApi (getPage, approve, reject: the owner area's Signups)
owner.ts             demosApi (the owner area's demos and their link), demoLinkApi (public: a demo's page, ask, I want this; the secret in the body), ownerApi (getShops, setShopPlan, getPlans, createPlan, updatePlan, setPlanPrices, reorderPlans, deletePlan, getBillingSettings, saveBillingSettings), plansApi (getOffered: public, the signup page)
billing.ts           billingApi (get, startCheckout, openPortal, buyPack, changePlan: Settings → Billing)
images.ts            imageApi (signUpload; upload: a file straight to Cloudinary with image-service's signature, returns its address)
```

Each object groups methods for a domain:

```typescript
// Usage pattern:
const result = await nodeApi.getAll(token);
const created = await entityApi.create(token, dto);

// Key API objects:
entityApi, entityTypeApi, entityAttributeApi, entityAttributeValueApi, entityVariantApi
nodeApi, nodeTypeApi, nodeGroupApi
serviceApi, serviceTemplateApi
externalConnectionApi, syncResourceApi, syncJobApi
mappingSetApi, fieldMappingApi
manualSyncApi, manualUnsyncApi
collectionRuleSetTemplateApi, collectionRuleOverrideApi
integrationLogApi, syncTargetConfigApi, queueMonitorApi
shopifyApi
```

### `manualSyncApi` methods

| Method                                | Description                                  |
|---------------------------------------|----------------------------------------------|
| `syncNode(token, nodeId)`             | Sync one node to all its sync resources      |
| `syncEntity(token, entityId)`         | Sync one entity                              |
| `syncService(token, serviceId)`       | Sync one service                             |
| `syncAllEntities(token, filter?)`     | Bulk sync all entities (optional type key)   |
| `syncAllNodes(token, filter?)`        | Bulk sync all nodes (optional type key)      |
| `syncAllServices(token, filter?)`     | Bulk sync all services (optional template key) |

## UI Component Notes

### `SearchableSelect`
Located at `src/components/legacy/SearchableSelect.tsx`. Props:

```typescript
interface SearchableSelectProps {
  options: SearchableSelectOption[];  // { value, label, description? }
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;                 // Hides clear button if true
}
```

Auto-focuses search input when opened. Filters by both `label` and `description`.

For lists too long to load (sync resources, later entities/nodes), pass `onSearchChange` (debounce it, e.g. 300 ms, and fetch matching rows from a paginated endpoint), `isLoading`, and `selectedLabel` so the chosen value keeps its label when it is not among the current results — see `CollectionRuleOverrideForm`.

### Picking entities

Never load all entities. Use `EntityPicker` (`components/entities/`) for a single entity — it searches `GET /entities` and resolves the selected id — and `useEntitySearch(search)` for custom lists such as checklists (debounced, cancellable, paged; render `<Pagination>` with its `meta`). To show one known entity, look it up with `entityApi.getPage(token, { ids: [id], limit: 1 })`; for whole-list exports use `entityApi.getAllPages`.

### Loading data in effects

`react-hooks/set-state-in-effect` is at zero; keep it there. Set state only when an answer arrives (in `.then` / `.catch` / `.finally`), never synchronously in an effect body, and never from an `async` function the effect calls. Three patterns, by need:

- **Loaded once** (lookups, a page's first data): fetch inside the effect with a promise chain and a `cancelled` flag; `isLoading` starts `true` and `.finally` clears it (Shopify connection page, `SalesChannelConfig`, `ManualSync`).
- **Reloaded after a change** (create, delete, import): a `fetchX(token)` promise chain used by the effect, plus a `loadX()` wrapper for the handlers that sets loading first (service-templates, node-groups, collection-rule lists).
- **Refetched when an input changes** (page, filter, selected queue, entity): derive loading instead of storing it — a request key from the inputs and a reload counter, `loadedKey` set in `.finally`, `isLoading = loadedKey !== requestKey`; handlers bump the counter (integrations page, `ManualUnsync`, `SyncedCollectionList`, Queue Monitor jobs, `ConnectionForm`). When the data itself is keyed by its request, store `{ key, items }` and show it only while the key is current (`MappingSetForm`: source fields, subtypes, target fields).

`AuthContext` knows it runs in the browser through `useSyncExternalStore` (no `mounted` effect) and derives `isLoading` from whether the stored token's user has been checked.

### Paginated lists

Paginated endpoints return `{ data, meta }`. Keep `page` in state, pass it and the filters to the API's `getPage(...)`, reset `page` to 1 whenever a filter changes, and render `<Pagination meta={meta} onPageChange={setPage} />`. Bulk selection works on the current page. Whole-list actions (CSV export) fetch every matching row with `fetchAllPages` (see `serviceApi.getAllPages`); give the export drawer `preSelectedCount` instead of an id set. Fetch the page inside the effect with a cancel flag so a slow response for an old query cannot overwrite a newer one (services page).

### `Modal`
Located at `src/components/legacy/Modal.tsx`, for screens not yet moved; a moved screen uses `Dialog`, `AlertDialog` or `Sheet` from `components/ui` (ui-rules.md → 8).

```typescript
<Modal isOpen={bool} onClose={fn} title="..." size="2xl">
  {children}
</Modal>
```

Sizes: `sm | md | lg | xl | 2xl | 3xl | 4xl`

## Conventions

- **Deletes** — for a record whose delete can take others with it (entities, nodes, service templates), fetch `xApi.deleteImpact` and confirm with `confirmDeleteWithImpact(name, impact)` from `useConfirmDeleteWithImpact()` (`src/lib/delete-confirm.ts`, tested: the question in the reader's language); pass its result to `xApi.delete(token, id, confirmed)` so `cascade` is sent only when needed
- **Images** — plain `<img>`, not `next/image`: thumbnails come from Cloudinary or from any URL a user entered, so `next/image` would need an allow-list of every source domain (`@next/next/no-img-element` is off in `eslint.config.mjs`)
- **Feature-based component folders** — one folder per domain under `components/`
- **Client components** — add `'use client'` for components using hooks/state
- **No server actions** — all data fetching is client-side via `api.ts`
- **Error handling** — page-level `onError`/`onSuccess` props passed down to feature components
- **Loading state** — `isLoading: string | null` pattern for tracking which specific operation is loading
- **Parallel data fetching** — use `Promise.all` when multiple independent requests are needed

## Environment Variables

```
NEXT_PUBLIC_API_URL   # API Gateway URL (default: http://localhost:4000/api)
```
