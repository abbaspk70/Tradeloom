# Dashboard redesign

**Status:** decided 2026-12-31; steps 1 (the UI rules and their check) and 2 (the theme, the components, the gallery and the screen tests) built the same day. Direction chosen the same day: A's look and home, B's signup (below).

## Problem

The dashboard grew screen by screen without a design system. In `tradeloom-frontend/src` (2026-12-31):

- `components/ui` has `Button` (used about 200 times), `Modal`, `Card`, `PageHeader`, `EmptyState` and a few editors. There are no shared form fields, tables, tabs, badges or toasts.
- About 245 hand-written `<input>`s, 37 hand-built tables, and 6 home-made overlays beside `Modal`.
- Colours are written on each screen (`bg-blue-600`, `bg-indigo-600`, `bg-green-100`, …), with no theme colours. Every screen differs a little, and a change of look touches about 150 files.

The user's view (2026-12-31) is that the dashboard looks old-fashioned, and that consistency needs hard rules, as the backend has in the root `CLAUDE.md`.

## Decisions (2026-12-31)

1. **No second app.** The new design is built inside `tradeloom-frontend` and replaces the old screens one at a time, each at the same address. This keeps the API layer (`src/lib/api`, `fetchParsed` with the contracts), sign-in, plan features, the message files, `safeHtml`, the CSP and the tests. A parallel app would need every backend change, error code and translation made twice, until it also covered the catalog and sync screens.
2. **shadcn/ui** (copied component code on Radix primitives, themed with CSS variables on Tailwind 4), with **react-hook-form** and the Zod resolver (forms validated by the same contracts as the gateway), **TanStack Table** for tables and Radix Toast for toasts (sonner was chosen first and dropped 2026-12-31: it injects its stylesheet without the CSP nonce, so the strict CSP blocks it). Each package follows Standard Practice → Dependencies (exact version, at least two weeks old, `npm audit` first).
3. **Order** (with the gaps below: the widget's neutral names first; permissions, error reports and screen tests with the frame and the gallery; the cookie sign-in with the domain):
   1. Hard UI rules ([ui-rules.md](ui-rules.md), **written 2026-12-31**): theme colours, spacing, type scale, forms, tables, statuses, overlays, empty, loading and error states, and wording. A check (`src/lib/ui-rules.test.ts`, in `npm run test`) fails on a raw field, `<table>`, `<button>`, home-made overlay or colour class outside `components/ui` (colours inside it too); the old screens are listed with their counts in `ui-rules.exceptions.json`, and the list only shrinks. **Built 2026-12-31.**
   2. The missing components. **Built 2026-12-31**: the theme in `packages/brand/theme.css` (light and dark, Instrument Sans), the components in `src/components/ui` (ui-rules.md → 1 lists them; the old ones moved to `components/legacy`), dark mode for moved screens only (`THEMED_SCREENS`, next-themes with the CSP nonce), the gallery at `/dev/ui` and its screen tests (`e2e/gallery.spec.ts`: Playwright and axe, light and dark, Swedish and English, desktop and phone; in the Images workflow against a production build). Packages added (exact, at least two weeks old, `npm audit` clean for them): `radix-ui` 1.9.0, `class-variance-authority` 0.7.1, `clsx` 2.1.1, `tailwind-merge` 3.7.3, `lucide-react` 1.93.0, `react-hook-form` 7.93.0, `@hookform/resolvers` 7.0.21, `next-themes` 0.4.6; dev: `tw-animate-css` 1.5.0, `@playwright/test` and `playwright-core` 1.66.0, `@axe-core/playwright` 4.14.1. TanStack Table and Query come with their first users (the first list screen, the frame).
   3. The new frame (sidebar or top menu, header, page layout). **Built 2026-12-31** (`src/components/frame/`, the dashboard layout): the menu by use from one definition (`src/lib/menu.ts`, tested) asking `can()` (`src/lib/permissions.ts`, tested); a sidebar on a computer, a header with the shop's name and a bottom bar (three daily items and Mer, a sheet with the whole menu and the foot) on a phone; the foot holds Inställningar, the person and the shop's name (`tenantName` on `/auth/me`), the language and Logga ut; a skip link; the counts (new leads, change sets waiting) through TanStack Query (`@tanstack/react-query` 5.108.7, `src/lib/query/`, keys starting with the tenant), read every 60 s, on focus, on navigation and when a lead changes; admins see locked items and a locked page (gap 6); a one-line note about the new menu until closed (kept in the browser); browser errors reported (gap 4). Every screen keeps its address and sits in the frame unchanged; the frame stays light until its screens move (it is not in `THEMED_SCREENS`). Screen tests: `e2e/frame.spec.ts` against the fake API (`e2e/fake-api.ts`, every answer parsed by its contract).
   4. The screens a chat-only pilot sees: signup and login, the dashboard, Chat, Leads, Conversations, Unanswered questions, Settings (profile, team, billing). Each one is checked in a browser in Swedish and English, on desktop and phone.
      - 4a, the pages before sign-in: **built 2026-12-31**. Login, signup in three steps, forgot and reset password, the confirm and invitation links and the Connect Claude consent page, on the theme in light and dark (`THEMED_SCREENS`), each a card in one shell (the product's name, the language, the company's details); forms on the one form pattern (`components/auth/auth-forms.ts`, tested); the signup changes below; screen tests in `e2e/auth.spec.ts` (every page in both themes and languages with axe, the forms' errors, signup's steps and what it sends).
      - 4b, the dashboard home: **built 2026-12-31**. Foundation 6 in `components/home/home-state.ts` (tested): setting up shows the setup path (progress, the current step open with its hint and button, Testa boten beside it); running shows Väntar på dig (the five newest new leads, each with Ring, Mejla and Markera kontaktad, a booking request's time as a badge; read every 60 s), the questions the bot could not answer (the three most asked), the month's numbers and the steps still open; contact-only the leads with the billing banner; a plan without the chat its own checklist and shortcuts from the menu. Staff see only the leads. The reads go through TanStack Query (`components/home/use-home-data.ts`); marking a lead contacted updates the list, the month and the frame's count. **The month instead of the week**: chat statistics are kept per month only (`ChatMonthStatistics`), so the home shows Den här månaden; a week needs a weekly count in chat-service first. Screen tests in `e2e/home.spec.ts` (both states, Staff, the empty list, axe in both themes and languages).
      - 4c, Leads: **built 2026-12-31**. The list is a `DataTable` (`@tanstack/react-table` 9.3.1) with its state in the address (`/chat/leads?status=all&locationId=…&page=2&lead=…`, `useListState`), filters Nya, Kontaktade, Bokade, Avslutade, Alla and a location filter for a shop with several; a lead opens in a `Sheet` beside the list (`?lead=`, so back closes it and a link opens it): call and email buttons, the question, the time that suits, the booked time, the location, why the form, the conversation, the status buttons and Confirm booking on the one form pattern (`components/leads/lead-booking.ts`, tested). The lead email links to the lead itself (`/chat/leads?lead=<id>`; a job queued before links to the list). Marking a lead changes the home, the list and the menu's count together. Screen tests in `e2e/leads.spec.ts` (the filters and back, a row and a link opening a lead, a status, a booking with its errors, the empty states, Staff, axe with the sheet open).
      - 4d, Conversations and Unanswered questions: **built 2026-12-31**, together, because an unanswered question opens its conversation in the same sheet (`components/conversations/ConversationSheet`). Conversations is a `DataTable` with its filter, search and open conversation in the address (`/chat/conversations?filter=not_answered&search=…&conversation=…`, `conversations-list.ts`, tested); the search goes into the address 300 ms after typing stops, replacing the entry instead of adding one per letter (`useListState`'s `change(…, { replace: true })`). The sheet shows the messages, why the form was shown, the lead with its status and a link to it on Leads, and Delete through an `AlertDialog` (a visitor's privacy request; it also removes the lead and its unanswered questions, so those lists and the menu's count read again). Unanswered questions shows the groups as cards, each question a link to `?conversation=<id>`, and Add an answer → Chatbot → Knowledge. Screen tests in `e2e/conversations.spec.ts`.
      - 4e, the Chatbot screen (`/chat`, its six tabs; the page is now called Chattbot like its menu item), in three parts. **Part 1 built 2026-12-31**: the tabs in the address (`?tab=`, an unknown one opens Inställningar; a tab once opened stays mounted, so switching tabs keeps unsaved changes; `components/chat/ChatScreen.tsx`), Inställningar on the form pattern in four cards (the chat, contact forms, links in the answers, product questions; `chat-settings-form.ts`, tested, checked by `SaveChatSettingsSchema` itself through `withContract`, so the gateway's rules and messages are the form's), På din webbplats (the line to paste, the keys in a table, Revoke through an `AlertDialog`), Testa (a live log) and Användning (the meter shared with Inställningar, `UsageMeter`; the twelve months as a table, cards on a phone, and what each column counts written out instead of only on hover). Reads and changes in `use-chat.ts` (TanStack Query, keys under 'chat', shared with the home). Screen tests in `e2e/chat.spec.ts`. **Part 2 built 2026-12-31**: Utseende on the form pattern in four cards (name, logo and colour; the button; the greeting; pages), checked by `ChatLookSchema` (`lookFormSchema` in `chat-look.ts`, tested), the logo through the new `ImageField` (`components/ui`, in the gallery; the screen passes its upload, so the component calls no API), the colour typed with the browser's picker inside the field, the icons as a radio group, the live preview beside the form (sticky on a computer) with Dator / Mobil. Axe on the phone preview found the widget's message list unreachable by keyboard, fixed in the widget (chatbot.md). **Part 3 built 2026-12-31**: Kunskap: the facts per kind in a table (a kind written on this tab links to its card), Uppdatera and Läs in på nytt; Dina tjänster och priser (chat-only shops: grouped by category, add and edit in a `Dialog` on the form pattern, the typed prices read first and then checked by `SaveChatSimpleServiceSchema`, `simpleServiceFormSchema`, tested; Import CSV as a `Dialog` with the server's dry run as badges, removing the services the file leaves out asked again in an `AlertDialog`, the file chosen through a button so the browser's own words never show); Dina frågor och svar (a `Dialog` checked by `SaveChatQuestionSchema`, `chat-question-form.ts`, tested; the suggested questions as buttons opening it filled in); the pages' questions and answers (catalog or trade-in) with Används / Utelämnad as badges; Dina webbsidor (two small forms, the list as a table with each page's state as a badge, read again every 3 s while a page waits, and the counts once it has been read). Every remove asks through an `AlertDialog` (`ConfirmRemove`), every change ends in a toast. On a phone the state and the buttons go under each row instead of in columns. `/chat` and every page under it are in `THEMED_SCREENS`; the gallery's "stays light" check moved to `/trade-in`. The Chatbot screen is done. Then Settings (profile, team, billing).
      - 4f, Settings (`/settings`), in parts. **Part 1 built 2026-12-31**: the frame (`components/settings/SettingsScreen.tsx`): the tab in the address (`?tab=`; a tab the person may not see, Team and Billing for Staff, opens Företagsprofil), on a computer a list beside the page in two groups (Ditt företag, Ditt konto), on a phone a list above it; a tab once opened stays mounted. Profil (name and email on the form pattern, checked by `UpdateProfileSchema`, the menu's foot updated through `refreshUser`; Språk och utseende: the language and Ljust / Mörkt / Som systemet; Dina uppgifter: download, and Ta bort mitt konto with the password in an `AlertDialog`), Säkerhet (the sign-in pages' password rules, `changePasswordFormSchema`), Team (members in a table with the role as a select, the owner as a badge; invitations with Utgången as a badge; Bjud in in a `Dialog` with the role as radio cards, `team-form.ts` tested; every remove and cancel through `ConfirmRemove`; `use-team.ts`) and Abonnemang (the plan with Testläge as a badge, the plans as cards with Per månad / Per år, Byt asked in an `AlertDialog`, extra messages; back from Stripe it reads again every 2 s until confirmed, `afterStripe` in `billing-text.ts` tested; `use-billing.ts`). `ConfirmRemove` and `LoadFailed` moved to `components/ui`, shared by Chat and Settings. Screen tests `e2e/settings.spec.ts`. Testing found that a wrong current password signed the person out (the token refresh's error handling caught the retried request's 401), fixed in `src/lib/api/client.ts` (tested). **Part 2 built 2026-12-31**: Företagsprofil, Platser and Riktlinjer för innehåll on the form pattern, each checked by its contract (`business-form.ts`, `location-form.ts`, `guidelines-form.ts`, tested) and read-only for Staff (they could press Save before and got a refusal; a new `settings.edit` rule in `can()`). Platser: the list with ▲▼ and Inaktiv as a badge, the location's form in a `Sheet` (address, contact, one row per day with its times; a day that closes before it opens is shown on its own row; further periods are kept), Ta bort asks and says that leads which chose the location keep everything but the location. A save refreshes the home's chat checklist and Leads' locations (`use-shop-settings.ts`). Still open (part 3): E-postmallar, Bildlagring and API-nycklar stay the old components; `/settings` goes into `THEMED_SCREENS` once they have moved (until then the whole screen stays light, which Profil's appearance text says).

   The catalog, integration and owner screens move when they are next touched.
4. **Dark mode:**
   - It comes with the theme colours: every colour is a named light and dark value, so a moved screen gets it at once.
   - The default follows the device ("Som systemet"). Settings → Profile has *Ljust / Mörkt / Som systemet* beside the language switch, saved in the browser (a phone and a computer may differ; no backend change).
   - The theme is set before the first paint, so there is no flash (`next-themes`, with the request's CSP nonce).
   - Only moved screens get dark mode; old screens stay light until they move.
   - Every new screen is checked in both.
   - The chat widget (the shop's colours, on the shop's site) and the emails are not part of it.
5. **Signup changes** in every mockup (**built 2026-12-31**, step 4a):
   - The company short name ("kortnamn") goes; the shop's address is made from its name, and a clash gets a number. Built in auth-service (`toSlug`, `firstFreeSlug`); `companySlug` stays an optional field of the signup request (a public contract changes only by adding), still refused with 409 when taken. Two signups of one name at the same moment: the second gets a 409 and sends again.
   - The password rule is shown at the field.

## Foundations (decided 2026-12-31)

Cheap while the screens are rewritten, expensive afterwards. They go into `ui-rules.md` from the first screen.

1. **Data through TanStack Query.** Today 95 files load data by hand in effects (the three patterns in `tradeloom-frontend/CLAUDE.md` → Loading data in effects), with no cache and no refresh. New screens read through query hooks over `src/lib/api` (`fetchParsed` stays the one way to call the API):
   - a shared cache, refetched when the window regains focus;
   - polling (30–60 s) for the counts in the frame ("3 nya", unanswered questions);
   - every change invalidates the queries it touches, so a lead marked contacted updates the badge, the inbox and the week's numbers together.

   A moved screen drops its effect patterns.
2. **A list's state is in its address.** Page, filters, sort and search are query parameters (`/chat/leads?status=new&locationId=…&page=2`), read and written through one helper, so back, reload and a shared or emailed link (the weekly summary) keep them. Today they are component state.
3. **The brand name and other product values in one place**: see *Product values* below. Renaming is then one change.
4. **One menu definition for every kind of shop.**
   - The sidebar is built from a list of items, each naming the role (`ALL_ROLES` / `ADMIN_ROLES`) and plan feature (`src/lib/plan-features.ts`) it needs, in groups.
   - A chat-only shop sees about six items; a shop with `catalog`, `store_sync` and `trade_in` sees its groups (about 20 items); Staff see less; the platform owner's area is its own group.
   - No screen hides menu items itself.
   - The arrangement: see *Menu arrangement* below.
5. **The phone layout is part of the frame.**
   - At phone width, a bottom bar with the four most used items (Översikt, Förfrågningar with its count, Samtal, Mer), where Mer opens the rest of the menu.
   - Lists turn into stacked cards, and the main action stays a full-width button within thumb reach.
   - Mocked up before the frame is built.
6. **The home page follows the shop's state, by one rule**:
   - **Setting up** (until the chat is on the website, the checklist's last step): the setup path, with the current step open and Try it beside it.
   - **Running**: the customers waiting first, then the questions the bot could not answer, and beside them the month (the week once chat-service counts weeks; step 4b) and the setup steps still open (gone at 7 of 7).
   - **Contact form only** (an ended plan, `chatContactOnly`): the leads, with the billing banner.

   The state is computed in one helper with a test, never in the page's markup.
7. **One theme package for the dashboard and the website.**
   - The colours (light and dark), the typeface and the corner radii go in a small workspace package (`packages/brand`: CSS variables and the Tailwind 4 `@theme`, with the product name and logo, see *Product values*), imported by `tradeloom-frontend` and `tradeloom-website`.
   - The chat widget's default colours come from it too; a shop still sets its own.
8. **Room for more than one shop per person.** A user has one shop today (`User.tenantId`). Web agencies (go-to-market phase 2) would manage several. Not built now, but:
   - the frame keeps the shop's name where a shop switcher would go;
   - no screen or helper assumes the browser holds only one shop's data (cache keys start with the tenant id).

### Menu arrangement (decided 2026-12-31)

Today's sidebar (`SidebarNav.tsx`) follows the order the features were built: Dashboard, Trade-in, Entities, Pages, Services, Chat, Integrations, Settings. Leads, the screen a chat shop uses every day and the only one Staff see, is the fourth item inside Chat. Drafts is listed twice (under Pages and under Chat). Every section lists its setup pages, so a shop with every feature sees about 20 items. The new frame orders the menu by use:

| Group | Items | Shown to |
|---|---|---|
| Daily work | Översikt, Förfrågningar (count of new), Konversationer, Obesvarade frågor, Utkast (one item for every kind, count waiting) | Everyone by plan; Staff: Översikt, Förfrågningar |
| What the bot and the store know | Chattbot, Tjänster, Objekt, Sidor, Inbyte | By plan feature, admins |
| Your web shop | Integrationer | `store_sync`, admins |
| Foot | Inställningar; the person and the shop's name (where a shop switcher would go) | Everyone |
| Tradeloom | Signups, Shops, Plans, Billing | The platform owner, as its own group |

- **Förfrågningar is a top item.** Trade-in requests may later sit beside it as a second kind of customer waiting.
- **Setup pages become tabs of their main screen**: Tjänster gets Tjänster, Tjänstetyper and Egna fält; Objekt gets types, variants and attributes; Sidor gets page types and groups. The menu is then about 11 items for a shop with every feature and 6 for a chat-only shop. Until a catalog screen moves, its setup pages stay listed under it in the new frame.
- **The phone's bottom bar** is built from the same definition: the first three daily items and Mer.
- **Addresses do not change**, only positions: bookmarks, email links and the weekly summary keep working. The shop's people get a one-line note in the dashboard when the new frame arrives.

### Product values (decided and built 2026-12-31)

Values about Tradeloom itself that will change (the name is not decided, the company does not exist yet, the domain is temporary) are written once and read everywhere, never typed into a screen, message, email or page:

| Value | Where it lives (built 2026-12-31) | Read by |
|---|---|---|
| Product name | `BRAND_NAME` in `packages/brand` (`@tradeloom/brand`, the workspace package the theme will join, foundation 7); dashboard messages write `{brand}`, filled in once when they load (`withBrand`; a test fails on the name written out) | The dashboard, the website (was `NEXT_PUBLIC_BRAND_NAME`), Tradeloom's own emails and alerts, the chat's page reader |
| Company details: legal name, organisation and VAT number, postal address, support email, website, terms, privacy policy, processing agreement | `OperatorProfile` (one row, tenant-service), edited in Owner → Billing → Company details, public through `GET /company`; every field empty until the company exists, and an empty one is left out | The sign-in pages' foot and the sidebar's foot (company line and links), the signup page ("By creating an account you accept the terms", privacy), the website's footer and contact page (was `NEXT_PUBLIC_CONTACT_EMAIL`), the footer and Reply-To of Tradeloom's own emails (website, support address) |
| The app's address | `APP_URL` (env) in the services; the website's `NEXT_PUBLIC_APP_URL` still falls back to the server's address in code, changed with the domain | Links in emails, the website's signup links |
| Plans: names, prices, allowances, features | Always from the API (`GET /plans`); the mockups' "Chatt 495 kr" is data | Signup, the website, Billing |
| Market defaults | `DEFAULT_CURRENCY` (contracts) beside `SHOP_TIME_ZONE`, until a second market exists; signup, the website and Tradeloom's emails use it (the owner screens list SEK and EUR prices by name, on purpose) | Every screen showing a price |
| Rules shown to the user | The number from the contract that checks it: the password rule at signup's field (`PASSWORD_MIN_LENGTH`), the days a failed email can be sent again (`FAILED_EMAIL_KEPT_SECONDS`, `{days}` in `emailTooOld`) | — |

Not yet: a help address and a status page (none exist; they join the company details when they do); a logo (the frame shows the name until there is one). Not product values: a shop's own settings (already data) and the theme colours (foundation 7).

### Gaps found in review (decided 2026-12-31)

A second review of the design looked for what would be expensive to change once pilots use the dashboard. Each was checked in the code.

1. **The domain before the first pilot pastes the chat line.**
   - A pasted line points at the server's temporary address (`<script src="https://tradeloom.srv1136771.hstgr.cloud/chat-widget.js" data-key=…>`). The same address is in the Shopify app proxy, the Claude connector's URL, the Stripe webhook and every email link.
   - The widget's names on a shop's site carry the code name: the host element `<tradeloom-chat id="tradeloom-chat">` (a shop's CSS may target it) and the visitor's stored conversation (`tradeloom-chat:<key>` in the browser). The preview messages (`tradeloom-chat-preview`) and the `__tradeloomChat` guard are only ours.
   - Once pilots paste the line, a new domain or name means every shop pastes again, or the old address and names are kept working for good (Standard Practice → Public contracts change only by adding).
   - **Decided:** the domain is bought and in use before the first pilot outside phoneneed (the user's to-do, with the brand; B7). Before that, the widget gets neutral names (`<chat-widget id="chat-widget">`, its stored key read from the old name once), the old ones kept. **Built 2026-12-31**: `<chat-widget id="chat-widget">`, sessionStorage `chat-widget:<key>` (an old key's conversation carried over once), the guard `__chatWidget` with `__tradeloomChat` still honoured and set, the preview's messages `chat-widget-preview` (the old type still accepted). Nothing outside the script used the old names (phoneneed.se's theme and our docs checked). The pasted line itself never had the name in it; its address changes with the domain.
2. **Sign-in in a secure cookie, not the browser's storage.**
   - Today the tokens are in `localStorage` (`auth_tokens`, 22 places read it). The strict CSP keeps the risk low, but a script that ever ran on the page could read them.
   - **Decided:** an httpOnly, `Secure`, `SameSite=Lax` session cookie on the app's domain (refresh in a second httpOnly cookie, a CSRF check on writes), built with the domain change (it needs the final host), through the API client the new data layer uses. The connector's personal access tokens and OAuth stay as they are.
3. **Permissions as one helper, not role checks in screens.**
   - Today 46 places in screens compare the role (`role === …`, `isAdmin`).
   - **Decided:** one `can(user, action)` helper (`src/lib/permissions.ts`, tested) mirroring the gateway's `@Roles` and plan features; the menu definition (foundation 4) and every new screen ask it. A new role (Staff who see conversations, a booking role) is then one change there and on the gateway. Built with the new frame; old screens move when they move. **Built 2026-12-31.** It follows the gateway, not the menu table above, where they differ: Staff keep the catalog screens (Tjänster, Objekt, Sidor, Inbyte) because the gateway's catalog controllers carry no role, and Utkast (a catalog's, or a chat's for admins); changing that is a gateway change first.
4. **Errors in the browser are reported.**
   - Today nothing tells us when a screen breaks in a pilot's browser.
   - **Decided:** the frame catches errors (`window` errors, unhandled rejections, React error boundaries) and sends one short report to a public gateway route (rate-limited, the message without query strings, the screen's path, the release, no personal data, no request data), which raises an alert on the existing `alert` queue (one per kind and hour). Built with the new frame. **Built 2026-12-31**: `POST /client-errors` (public, 10 a minute per address, at most 20 alerts an hour per gateway; `ClientErrorReportSchema` in contracts: kind, message up to 300 characters, path) cleans the text again (`scrubClientErrorText`: no query strings, email addresses, ids or long numbers, a web address only as `<site>/path` so no link someone else wrote reaches the email; the path only of segments of letters, digits, `-` and `_`, with ids as `:id`, long numbers as `:number`, anything else as `:value`) and raises a `browser_error` alert naming the screen, marked as unverified (anyone can send one; `TRUST_PROXY` makes the per-address limit count each visitor, not Caddy). The browser sends at most 5 reports a page load, each message once, and skips what is not ours (an API error under 500, extensions, `ResizeObserver`, aborted requests); the dashboard's error boundary (`(dashboard)/error.tsx`) reports a broken screen and offers Försök igen and Till översikten. The release is left out: putting the commit into the frontend would restart it on every deploy; the alert's time and the deploy log say which release it was.
5. **Screen tests from the first new screen.**
   - Today only helpers are tested (Vitest) and the live server is checked after a deploy (`deploy/checks`).
   - **Decided:** browser tests (Playwright) of the pilot path in GitHub Actions, against a fake API answering from the shared contracts' schemas (so a drifting fake fails), each screen also checked for accessibility (axe) in light and dark, Swedish and English. Every new screen comes with its test; built with the component gallery.
6. **Features outside the plan are shown locked, not hidden, to admins.**
   - Today a screen the plan lacks is hidden.
   - **Decided:** in the menu, an admin sees the plan's missing parts that a website plan sells (the catalog in Chat Pro) as locked items with the plan that has them ("Ingår i Chat Pro"); they open a page saying what the part does, with Change plan (Settings → Billing). Parts sold only by talking to us (store sync, trade-in) show "Kontakta oss". Staff never see locked items. The menu definition (foundation 4) carries both states. **Built 2026-12-31**: one locked item per missing feature (`LOCKABLE` in `menu.ts`); the plan named is the first offered plan (`GET /plans`) with the feature, else Kontakta oss (the support address from the company details, when set); the locked page (`LockedScreen`) also opens when the address is typed; Staff read only that it is not in the package.
7. **One pattern for forms.**
   - The API's schemas are request shapes (`strictObject`, `nullish`, numbers); a form holds strings.
   - **Decided:** each form has a form schema of strings beside a `toRequest(form)` and `toForm(record)` pair, tested, and validates with react-hook-form's Zod resolver; the request is checked again by the contract before it is sent. Written into `ui-rules.md`; the company details card (`company-form.ts`) is the first of its kind.

**Later, not blocking:** notifications for new leads (browser push, the dashboard installed on the phone; needs a service worker and a CSP change); counting where pilots get stuck (our own events, nothing to a third party; personal-data.md first); keyboard shortcuts and a command menu; help in the app (OB5: the page layout keeps a place for a help link). A component gallery (`/dev/ui`, every component in light and dark) comes with the components, as where they are reviewed.

## Directions (mockups, 2026-12-31)

Three directions, each with the signup page and a chat-only shop's dashboard home. The mockups are a private canvas the user has.

- **A, Disken:** white and teal, Instrument Sans, a sidebar. Home is an inbox of the customers waiting ("Väntar på dig", with call, confirm and contacted actions); questions the bot could not answer are below it, and the week's numbers and setup progress are beside it. Signup is one page, beside an example of the shop's bot answering.
- **B, Lugn:** green-grey and pine, Albert Sans, a top menu of four items. Home is the setup path, with the current step open and a box to try the bot. Signup is three steps (plan, account, company), starting with plan cards.
- **C, Signal:** navy sidebar and orange, Bricolage Grotesque headings. Home leads with the week's result and the latest conversation in full, ending in its lead. Signup is a large headline over one form.

**Chosen (2026-12-31): A's look and home, with B's signup in steps (plan, account, company) in A's colours**, mocked up in light and dark. The theme's starting values (to become shadcn/ui's CSS variables; contrast at least 4.5:1 for text):

| Role | Light | Dark |
|---|---|---|
| Background | `#F5F6F8` | `#131A22` |
| Surface (cards, sidebar) | `#FFFFFF` | `#1A232D` |
| Line | `#E3E6EB` | `#2A3542` |
| Field border | `#CBD1D9` | `#3A4757` |
| Text | `#18202B` | `#E6EAEF` |
| Muted text | `#5B6573` | `#9AA5B1` |
| Accent (links, active item) | `#0E6E66` | `#6FDCCD` |
| Accent background | `#E3F1EF` | `#173A37` |
| Primary button / its text | `#0E6E66` / `#FFFFFF` | `#5ED3C4` / `#082A26` |
| Attention (new leads) / its text | `#B45309` / `#FFFFFF` | `#F2A93B` / `#2A1A03` |
| Booking label / its text | `#FCEFD9` / `#9A4A06` | `#3D2A10` / `#F7C483` |

Typeface: Instrument Sans (400–700), self-hosted through `next/font`. Corners 8 px (fields, buttons), 12 px (cards). The sidebar keeps the screens a shop has; a chat-only shop's home is "Väntar på dig" first.
