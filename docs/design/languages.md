# The dashboard's languages

Noted 2026-12-29 (Known Debt → Dashboard language). Status: **proposed, not started**.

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

## Glossary (to be approved before step 1)

Draft: [glossary.md](glossary.md) (2026-12-29).


One table of the product's terms in English and Swedish (e.g. lead, service type, service,
option, entity, page, trade-in, hand-off, allowance, knowledge, conversation), with a line
on what each means. English terms that are unclear or used for two things are fixed here
too, and reworded while their screens are moved, not in a separate pass first.

## Steps

1. Groundwork: the library, a language per person (default from the shop's), the glossary;
   sign-up, login, confirm and reset pages, the dashboard frame (sidebar, banners, checklists).
2. The screens a Chat or Chat Pro shop uses: Chat (all tabs), Leads, Conversations,
   Unanswered questions, Settings (business profile, locations, team, billing, emails).
3. Tradeloom's own emails to the shop, in the shop's language (as the visitor emails are).
4. Error messages: codes from the API, texts in the message files.
5. The catalogue screens (Chat Pro): entities, pages, services, service types.
6. Later or never: the full plan's integration screens; the owner area (the operator only)
   may stay English.

Each step: the screens moved, checked in a browser in both languages, no English left in
the Swedish screens of that step.

## Open

- The glossary's Swedish terms (the user approves).
- Whether a person's language or the shop's decides the emails to the shop.
