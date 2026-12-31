# Dashboard redesign

**Status:** decided 2026-12-31, not built. The direction (the look) is still to be chosen from three mockups.

## Problem

The dashboard grew screen by screen without a design system. In `tradeloom-frontend/src` (2026-12-31):

- `components/ui` has `Button` (used about 200 times), `Modal`, `Card`, `PageHeader`, `EmptyState` and a few editors. There are no shared form fields, tables, tabs, badges or toasts.
- About 245 hand-written `<input>`s, 37 hand-built tables, and 6 home-made overlays beside `Modal`.
- Colours are written on each screen (`bg-blue-600`, `bg-indigo-600`, `bg-green-100`, …), with no theme colours. Every screen differs a little, and a change of look touches about 150 files.

The user's view (2026-12-31) is that the dashboard looks old-fashioned, and that consistency needs hard rules, as the backend has in the root `CLAUDE.md`.

## Decisions (2026-12-31)

1. **No second app.** The new design is built inside `tradeloom-frontend` and replaces the old screens one at a time, each at the same address. This keeps the API layer (`src/lib/api`, `fetchParsed` with the contracts), sign-in, plan features, the message files, `safeHtml`, the CSP and the tests. A parallel app would need every backend change, error code and translation made twice, until it also covered the catalog and sync screens.
2. **shadcn/ui** (copied component code on Radix primitives, themed with CSS variables on Tailwind 4), with **react-hook-form** and the Zod resolver (forms validated by the same contracts as the gateway), **TanStack Table** for tables and **sonner** for toasts. Each package follows Standard Practice → Dependencies (exact version, at least two weeks old, `npm audit` first).
3. **Order:**
   1. Hard UI rules (`docs/design/ui-rules.md`, to write): theme colours, spacing, type scale, forms, tables, statuses, overlays, empty, loading and error states, and wording. A build check fails on a raw `<input>`, `<table>` or colour class outside `components/ui`; old screens are listed as exceptions, and the list only shrinks.
   2. The missing components.
   3. The new frame (sidebar or top menu, header, page layout).
   4. The screens a chat-only pilot sees: signup and login, the dashboard, Chat, Leads, Conversations, Unanswered questions, Settings (profile, team, billing). Each one is checked in a browser in Swedish and English, on desktop and phone.

   The catalog, integration and owner screens move when they are next touched.
4. **Dark mode:**
   - It comes with the theme colours: every colour is a named light and dark value, so a moved screen gets it at once.
   - The default follows the device ("Som systemet"). Settings → Profile has *Ljust / Mörkt / Som systemet* beside the language switch, saved in the browser (a phone and a computer may differ; no backend change).
   - The theme is set before the first paint, so there is no flash (`next-themes`, with the request's CSP nonce).
   - Only moved screens get dark mode; old screens stay light until they move.
   - Every new screen is checked in both.
   - The chat widget (the shop's colours, on the shop's site) and the emails are not part of it.
5. **Signup changes** in every mockup:
   - The company short name ("kortnamn") goes; the shop's address is made from its name, and a clash gets a number.
   - The password rule is shown at the field.

## Directions (mockups, 2026-12-31)

Three directions, each with the signup page and a chat-only shop's dashboard home. The mockups are a private canvas the user has.

- **A, Disken:** white and teal, Instrument Sans, a sidebar. Home is an inbox of the customers waiting ("Väntar på dig", with call, confirm and contacted actions); questions the bot could not answer are below it, and the week's numbers and setup progress are beside it. Signup is one page, beside an example of the shop's bot answering.
- **B, Lugn:** green-grey and pine, Albert Sans, a top menu of four items. Home is the setup path, with the current step open and a box to try the bot. Signup is three steps (plan, account, company), starting with plan cards.
- **C, Signal:** navy sidebar and orange, Bricolage Grotesque headings. Home leads with the week's result and the latest conversation in full, ending in its lead. Signup is a large headline over one form.

Proposed: A's home with B's signup. To be decided by the user, then shown in light and dark before building.
