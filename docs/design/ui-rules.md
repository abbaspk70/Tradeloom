# UI rules

**Status:** written 2026-12-31 (dashboard-redesign.md → Order, step 1). The check, the theme and the components with their gallery and screen tests are built (step 2, the same day); the frame too (step 3, the same day: `src/components/frame`, its screen tests in `e2e/frame.spec.ts` against the fake API `e2e/fake-api.ts`, whose answers are parsed by their contracts). A new screen's test uses the fake API and names every endpoint the screen reads (any other answers 404).

These are the dashboard's hard rules, like the backend's in the root `CLAUDE.md`: a screen that breaks one is a bug, even if it looks right. They apply to every new or moved screen in `tradeloom-frontend`. Old screens keep their current code until they move (Known Debt → Dashboard design), and *The check* below stops them from getting worse.

## 1. Components

- A screen is built from `src/components/ui` (shadcn/ui on Radix through the `radix-ui` package, copied into the repository and themed; files in kebab-case, imported one by one: `@/components/ui/button`) and from feature components made of them. The old shared pieces (`Button`, `Modal`, `SearchableSelect`, …) are in `src/components/legacy`, used only by screens not yet moved; a moved screen never imports from there. It never writes a raw `<input>`, `<select>`, `<textarea>`, `<table>` or `<button>`, and never makes its own overlay (`fixed inset-0`).
- A missing piece is added to `components/ui` first, with its states (default, hover, focus, disabled, invalid, loading) and its entry in the gallery (`/dev/ui`, `src/app/dev/ui/page.tsx`: every component in its states, light and dark, no sign-in, not indexed), then used. The gallery's sample content is written in the page in Swedish (a developer page, not a screen); the components' own words come from the messages (`ui.*`).
- Built (2026-12-31): `button` (variants, sizes, `loading`), `input`, `textarea`, `label`, `checkbox`, `switch`, `select`, `form` (`FormField`, `FormItem`, `FormError`), `badge` (tones), `card`, `tabs`, `table`, `skeleton`, `separator`, `dialog`, `alert-dialog`, `sheet`, `popover`, `tooltip`, `dropdown-menu`, `toast` (`toast.success(…)`, Radix Toast; Sonner was dropped because it injects its styles without the CSP nonce) and `theme-switch`; `radio-group` with signup's plan cards (step 4a); with Leads (step 4c): `data-table` (`DataTable`: TanStack Table 9 over one page, the first cell a link to the record, a click on the row goes there too, stacked cards on a phone, skeleton rows on the first load, the old rows faded while a new page loads), `pagination`, `empty-state` and `filter-group` (one filter's values side by side, one always on). With the Chatbot's Look tab (step 4e): `image-field` (`ImageField`: an image as its address with a preview, Upload or a dropped file, Remove; the screen passes `upload`). A list's state in the address: `useListState` (`src/lib/use-list-state.ts`, the pure part `list-state.ts`, tested): parameters with defaults and allowed values, a new filter starts at page 1, a parameter marked `opens` (the record beside the list, `?lead=`) keeps the page; defaults are left out of the address. A typed search changes the address 300 ms after the last key with `change(…, { replace: true })`, so back does not step through letters (Conversations, step 4d).
- A component in `components/ui` knows nothing about Tradeloom's data: no API calls, no message keys of a feature. Feature components live in their feature's folder.
- Icons come from one set (lucide, shadcn's own); an icon-only button has an `aria-label` from the messages.

## 2. Theme colours

Colours are only the theme's names, as Tailwind classes (`bg-background`, `text-muted-foreground`, `border-border`, `bg-primary text-primary-foreground`), never Tailwind's palette (`bg-blue-600`), `white`/`black` or an arbitrary colour (`bg-[#0E6E66]`). Each name has a light and a dark value, so a screen that uses only names gets dark mode at once. The values live in `packages/brand/theme.css` (foundation 7: `@import "@tradeloom/brand/theme.css"` after Tailwind, shared with the website later); every text pair is at least 4.5:1 (checked 2026-12-31).

| Name (CSS variable) | Used for | Light | Dark |
|---|---|---|---|
| `background` / `foreground` | The page, its text | `#F5F6F8` / `#18202B` | `#131A22` / `#E6EAEF` |
| `card` / `card-foreground` (also `popover`) | Cards, the sidebar, dialogs, menus | `#FFFFFF` / `#18202B` | `#1A232D` / `#E6EAEF` |
| `muted` / `muted-foreground` | Quiet areas (table heads, a disabled field); help text, dates | `#EEF0F3` / `#5B6573` | `#222C37` / `#9AA5B1` |
| `border` | Lines between things | `#E3E6EB` | `#2A3542` |
| `input` | Field borders | `#CBD1D9` | `#3A4757` |
| `primary` / `primary-foreground` (also `ring`) | The main button, focus rings | `#0E6E66` / `#FFFFFF` | `#5ED3C4` / `#082A26` |
| `accent` / `accent-foreground` | The active menu item, hover rows, links (`text-accent-foreground`) | `#E3F1EF` / `#0E6E66` | `#173A37` / `#6FDCCD` |
| `attention` / `attention-foreground` | What waits for the shop (new leads' count, "Väntar på dig") | `#B45309` / `#FFFFFF` | `#F2A93B` / `#2A1A03` |
| `booking` / `booking-foreground` | The booking label on a lead | `#FCEFD9` / `#9A4A06` | `#3D2A10` / `#F7C483` |
| `success` / `success-soft` | Done, connected, answered (text / its badge background) | `#067647` / `#E7F6EC` | `#75E0A7` / `#123326` |
| `destructive` / `destructive-foreground` / `destructive-soft` | Errors, delete buttons (text and button / the button's text / its badge background) | `#B42318` / `#FFFFFF` / `#FDECEA` | `#F97066` / `#2A0A07` / `#3A1A18` |
| `overlay` | The dimmed page behind a dialog or sheet | `rgb(24 32 43 / 0.45)` | `rgb(0 0 0 / 0.6)` |

- A new name is added to this table and to `packages/brand` together, with both values and its contrast checked; screens never invent one.
- Opacity of a name (`bg-primary/10`) is allowed for hover and selection only, never for text.
- What the shop chose (the chat's colour in the Look tab and its preview) is the shop's data, shown with `style`, not a theme name.

## 3. Type, spacing, corners

- **Typeface:** Instrument Sans (400, 500, 600, 700), self-hosted through `next/font` (`font-sans`); no second face. Screens not yet moved keep Arial on `body`, so a moved screen's outer element and every component carry `font-sans`. Numbers that line up (prices, counts in tables) use `tabular-nums`.
- **Type scale** (no other sizes on a screen):

  | Role | Class |
  |---|---|
  | Page title (one per page, `h1`) | `text-2xl font-semibold` |
  | Section or card title (`h2`) | `text-lg font-semibold` |
  | Body, fields, table cells | `text-sm` |
  | Labels | `text-sm font-medium` |
  | Help text, meta (dates, counts), badges | `text-xs` (`muted-foreground` unless it is a status) |
  | A big number (the week's count on the home page) | `text-3xl font-semibold tabular-nums` |

- **Spacing:** Tailwind's 4 px scale only, never an arbitrary value (`p-[13px]`). Page padding `p-4` on a phone, `p-6` from `md`; between a page's sections `gap-6`; inside a card `p-5`; between a form's fields `gap-4`; between a label and its field `gap-1.5`.
- **Corners:** `--radius` is 8 px: fields, buttons and badges `rounded-lg` (8 px), cards and dialogs `rounded-xl` (12 px), avatars and dots `rounded-full`. No other radii.
- **Shadows:** cards have a border, not a shadow; only overlays (dialogs, menus, popovers) cast one, the component's own.

## 4. Page layout

- Every page is the frame's `Page`: its title (`h1`), an optional one-line description, the main action at the title's right (on a phone, full width at the bottom within thumb reach), then the content. A page has at most one primary button in view.
- Setup pages of a main screen are its tabs (`Tabs`, with `?tab=` in the address), not menu items (dashboard-redesign.md → Menu arrangement).
- Width: lists and tables use the page's width; forms and settings read at most `max-w-2xl`.
- **The phone is checked on every screen** at 390 px: no sideways scrolling, tables turn into stacked cards (the `DataTable`'s phone view), dialogs become full-height sheets.

## 5. Forms

- One pattern, as `components/owner/company-form.ts` (gap 7):
  - a form schema of strings (what the fields hold) beside `toForm(record)` and `toRequest(form)`, in a `*-form.ts` with a test;
  - `react-hook-form` with the Zod resolver on the form schema; the request is the contract's type (`z.input<typeof XSchema>`) and is checked by the contract before it is sent.
    - A settings form whose fields are a contract's may instead add the contract's own check with `withContract(formSchema, Contract, toRequest, fieldOf)` (`src/lib/form-contract.ts`): each of the contract's issues goes to its field, in the reader's language (Chat → Settings, `chat-settings-form.ts`). A form with a check of its own first (a price typed as text) runs it in `superRefine` and then `addContractIssues(Contract, request, ctx)` (Chat → Knowledge, `simpleServiceFormSchema`).
- Every check of the form schema names its message from the messages (`z.string().trim().min(1, t('nameMissing'))`, saying what to do), never Zod's default text ("För lite(t): förväntade string att ha >=1 tecken").
- Every field is a `FormField` whose `render` returns a `FormItem` with a visible `label` around the one control (`layout="inline"` for a checkbox or switch); `FormItem` joins the help text and the error to the control and shows the error under it. A placeholder is an example, never the label. Help text and the error sit under the field and are joined to it with `aria-describedby`; an invalid field has `aria-invalid`.
- Optional fields say so ("valfritt"); required ones are not starred.
- A rule the user must follow is shown at the field, with its number from the contract (`PASSWORD_MIN_LENGTH`; Standard Practice → Product values).
- Errors: the field's own message under it; an API error with a code (`apiErrors.<code>`) under the field it is about, else above the buttons. A 5xx shows `(ref <correlation id>)`.
- The submit button names what happens ("Spara ändringar", "Skicka inbjudan"), is disabled and shows its spinner while saving, and the success toast repeats its verb ("Ändringarna sparades"). A form with unsaved changes asks before the page is left (`useLeaveGuard(form.formState.isDirty)`, `src/lib/use-leave-guard.ts`: the browser's own question on closing, reloading or another address; links inside the dashboard do not ask yet, as Next.js has no event before a client navigation) and says it has unsaved changes beside its button.
- Numbers, prices and dates are typed in the reader's language (comma decimals in Swedish) and turned into the request in `toRequest`.

## 6. Tables and lists

- A list is a `DataTable` (TanStack Table) over one page of the API's paginated endpoint; filters, sort, search and page are in the address (`useListState`, foundation 2) and run on the server, never on the loaded rows.
- Each row has one main way in (the row opens the record, or its first cell is a link); row actions beyond two go into a `DropdownMenu`.
- Bulk actions act on the selected rows of the current page and say how many.
- A small fixed table (a plan's prices, a lead's details) may use `Table` directly.
- Empty, loading and error follow section 9.

## 7. Statuses

- A status is a `Badge` with its word from the messages and, where it helps, an icon; never colour alone (Standard Practice → Accessibility).
- Each kind of status maps its values to a tone (`neutral`, `success`, `attention`, `destructive`, `booking`, `accent`) in one place per kind (as `chat-lead.ts` for leads), tested, never chosen in a screen's markup.
- Counts in the menu ("3 nya") are `attention` badges with the number and a word for screen readers.

## 8. Overlays

- `Dialog`: a short form or a choice that blocks the page (at most about six fields).
- `AlertDialog`: confirming something that cannot be undone. Its button repeats the action ("Ta bort tjänsten"), the cancel button is the default focus, and a delete with consequences lists them (`useConfirmDeleteWithImpact`). A Remove button in a list or card is `ConfirmRemove` (`components/ui/confirm-remove`: the question, then a toast).
- `Sheet`: a record's details or a longer form beside the list (a lead, a conversation), the list kept in view on a computer; full height on a phone.
- `Popover`, `DropdownMenu`, `Tooltip` for small things. A tooltip never holds the only copy of information.
- Every overlay closes on Escape and its close button, traps focus, returns focus to what opened it and has a title (Radix does this when the component is used as built).
- No overlay opens another, except an `AlertDialog` on a `Sheet`.

## 9. Empty, loading and error states

- **Loading:** a first load shows `Skeleton`s in the shape of what comes; a reload keeps the old data in view (TanStack Query) with a quiet indicator. No page shows only a spinner. A button's own work shows on the button.
- **Empty:** says what would be here and offers the action that fills it ("Inga förfrågningar än. De kommer när en besökare lämnar sina uppgifter i chatten." with a link to the chat's setup); a filtered list that is empty offers to clear the filters.
- **Error:** says what failed and what to do, with Try again where trying again can help; in the reader's language (`apiErrors.<code>`); never a raw message from a library. A screen that cannot load keeps the frame and its menu. A part of a screen whose read failed shows `LoadFailed` (`components/ui/load-failed`: its message and Try again).

## 10. Data, permissions and the menu

- Data is read through TanStack Query hooks over `src/lib/api` (`fetchParsed` stays the one way to call the API); query keys start with the tenant id (foundation 8); a change invalidates every query it touches (foundation 1). No data loading in effects on a moved screen.
- Who may see or do something is asked of `can(user, action)` (`src/lib/permissions.ts`, gap 3), never `role === …` in a screen.
- Menu items come from the one menu definition (foundation 4); a screen never hides menu items itself. A part the plan lacks is a locked item for admins (gap 6).
- The home page's state (setting up, running, contact form only) comes from its helper (foundation 6), never from the page's markup.

## 11. Wording

- Every text is a message in both languages (`tradeloom-frontend/CLAUDE.md` → Languages), with the glossary's terms (`docs/design/glossary.md`) and `{brand}` for the product's name.
- Sentence case everywhere ("Spara ändringar", not "Spara Ändringar"); no all-caps labels.
- Swedish speaks to the reader as *du*; English as *you*.
- Buttons are verbs naming the result; the same action keeps the same word through the flow (the button "Bekräfta bokning", the toast "Bokningen bekräftades").
- Errors say what happened and how to fix it; they do not apologise and do not blame the reader.
- Names in the UI follow the reader's world: *förfrågningar*, *tjänster*, *chattbot*; never the code's names (*leads*, *entities*, *tenant*).

## 12. Dark mode and accessibility

- Every moved screen is checked in light and dark, Swedish and English, desktop and phone, and comes with its screen test: `tradeloom-frontend/e2e/<screen>.spec.ts` (Playwright with axe, WCAG 2.1 AA; no console error or CSP violation; `npm run test:screens`, in the Images workflow against a production build). `e2e/gallery.spec.ts` is the model. A moved screen's address goes into `THEMED_SCREENS` (`src/lib/theme.ts`), which lets it follow the theme choice; every other screen stays light.
- Keyboard: everything works without a mouse, focus is always visible (`ring`), and the order follows the page.
- Every image a shop or visitor did not provide (an illustration, a logo) has alt text or `alt=""` if it only decorates.
- Motion answers the person's action (a sheet opening, a row confirmed); nothing moves by itself except a loading skeleton, and `prefers-reduced-motion` turns that off.

## The check

`src/lib/ui-rules.test.ts` (part of `npm run test`, so every push's Images workflow runs it) counts in every `.ts` and `.tsx` file under `tradeloom-frontend/src` (tests left out), by `src/lib/ui-rules.ts`:

| Rule | Counted | Where |
|---|---|---|
| `field` | `<input`, `<select`, `<textarea` | Outside `components/ui` and `components/legacy` |
| `table` | `<table` | Outside `components/ui` and `components/legacy` |
| `button` | `<button` | Outside `components/ui` and `components/legacy` |
| `overlay` | `fixed inset-0` | Outside `components/ui` and `components/legacy` |
| `colour` | Tailwind's palette (`bg-blue-600`, also with `hover:` and `/50`), `white`, `black`, arbitrary colours (`bg-[#…]`) | Everywhere, the two folders too |

`tradeloom-frontend/ui-rules.exceptions.json` lists each old file's counts (157 files on 2026-12-31: 336 fields, 189 buttons, 39 tables, 5 overlays, 3,609 colours). The test fails when:

- a file has more than its entry allows, or a file without an entry has any: use the components and theme names instead;
- a file has fewer than its entry says: lower or remove the entry in the same change, so the list only shrinks;
- an entry names a file that no longer exists.

Never add an entry or raise a count. A rule the check cannot see (type scale, spacing, wording) is checked in review and by the screen tests.
