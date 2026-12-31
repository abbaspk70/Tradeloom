# Go to market: selling the chat

Proposed 2026-12-27. How the chat (docs/design/chatbot.md) is sold to small businesses, and
what has to be built for that. The product side before launch is in chatbot.md → Before launch;
billing in [billing.md](billing.md). The brand name is not decided yet and is never written
in this repository (it is public).

## What is sold

One sentence: **it answers your customers' price and opening-hour questions at night and while
you are busy, and hands you the ones that want to buy.** Not a general AI assistant: it answers
only from the shop's own information, never guesses a price, and turns what it cannot answer
into a lead.

The argument: on the Chat plan (proposed 495 kr a month, billing.md § 3) one extra job or
booking a month pays for it, and the owner stops answering the same ten questions by phone.

First market: **Swedish repair businesses**: phones and electronics first (phoneneed.se is
the live reference), then bikes, tyres and small car workshops, watches, jewellery, shoes and
keys, appliances; driving schools also fit. Not targeted: hair salons, clinics and gyms
(their value is in booking systems they already have), medical, legal and financial advice,
order-status support for web shops. Quote-priced trades (cleaning, moving, painting) once
quote estimates are built (chatbot.md → Still open).

## How it is sold

### Phase 1: founder-led, 5–10 pilot shops

The sales tool is the shop's **own** bot:

1. Pick a repair shop with a usable website (near Stockholm first, so a visit is possible).
2. Before contacting it, prepare its demo: a demo shop in Tradeloom with its website's pages
   and price list, so the bot already answers its real questions (the demo-prep tool, below).
3. Call or visit: "I have set up a chat assistant that answers your customers' price questions;
   want to see it answer with your prices?" The owner asks it questions on the phone.
4. Offer a pilot: free or half price for 2–3 months, for feedback and permission to name them
   as a reference.
5. Show phoneneed.se as proof, with real numbers from its statistics (questions answered, leads,
   conversations outside opening hours), published only with the shop's agreement.

Each pilot is also chatbot.md's L3: note where the owner gets stuck in setup, and run the
answer test on their data (paid, with the user's agreement).

### Phase 2: channels that bring many shops

- **Web agencies and freelancers** who build small businesses' websites: they recommend or
  resell it for a share.
- **Parts suppliers and trade associations** of repair businesses: a newsletter mention or a
  member discount.
- **Referrals**: a free month for the shop that brings another.
- **"Chat by …" in the widget**: every chat window advertises it; removable on a higher plan.
- Later: Google Ads on searches such as "chatbot för hemsida", the WordPress plugin directory
  (chatbot.md L4), articles about the questions repair shops get.

## What to build

### Before selling to strangers

- **M1 The public website** on Tradeloom's own domain (waits for the brand name and the domain,
  chatbot.md 4d): what it does in one sentence, a live demo, prices (from the offered plans,
  `GET /plans`), signup, Swedish first. **Our own bot on it**, answering questions about
  Tradeloom (a chat-only shop of our own): the best demo, and it tests the product daily.
  **M1 design (2026-12-28, for review)**:
  - *Message*: one promise for Swedish repair shops ("answers your customers' price and
    opening-hour questions at night and while you are busy, and hands you the ones who want to
    buy"); sells the outcome (fewer calls, leads at night, correct prices), never "AI"; every
    claim backed by something visible (our bot on the page; phoneneed.se's numbers only with the
    shop's agreement).
  - *Plans on the site*: Chat and Chat Pro, from `GET /plans` (the offered plans without
    `store_sync`), never typed into the site; monthly / yearly (the yearly saving computed from
    the prices), excl. VAT, the trial and the extra pack. Chat: the shop's website pages and own
    services list, 1,000 answers. Chat Pro: also the full catalogue (devices, repairs, pages),
    3,000 answers. The full plan (store sync, trade-in) is not sold on the site: "Have a web shop?
    Talk to us".
  - *Pages* (Swedish first, English later at `/en`): home (promise, "Try it free", our own bot
    open beside it, how it works in three steps, real questions it answers, proof, prices, FAQ),
    pricing (`/priser`: the comparison, trial, pack, billing FAQ), a page for repair shops, then
    the legal pages (M2) and contact. Signup stays the app's (`/signup?plan=…`).
  - *Technically*: its own Next.js workspace `tradeloom-website/` (not the dashboard: its pages
    are built per request for the CSP nonce, the site should be static and indexed), pages built
    ahead and refreshed hourly (prices follow the Plans screen); on the server behind Caddy: the
    brand domain → the website, `app.<domain>` → the dashboard, the widget script and API on the
    app domain. No cookies, so no banner; statistics later with a cookieless tool (M5). The brand
    name is one constant in `@tradeloom/brand` (since 2026-12-31, shared with the dashboard and the
    emails; was `NEXT_PUBLIC_BRAND_NAME`), the placeholder until the name is decided.
  - *Review copy (2026-12-29)*: https://tradeloom.srv1136771.hstgr.cloud/preview, built with
    `WEBSITE_BASE_PATH=/preview` (image `website`, compose service `website`, Caddy route with
    `X-Robots-Tag: noindex`). Since 2026-12-30 its pages send a Content-Security-Policy with a
    nonce per request (`src/proxy.ts`, as the dashboard; no `'unsafe-inline'` scripts): hashes
    were no option, since Next.js's inline scripts carry each page's prices. So the pages are
    rendered per request; the plans stay cached for an hour.
  - *Draft built 2026-12-28*: home and pricing in `tradeloom-website/` (dev on port 4013), prices
    from the live `GET /plans`; our own bot when `NEXT_PUBLIC_CHAT_KEY` is set, else an example
    conversation. Built 2026-12-30: the repair-shop page (`/verkstader`: prices per model,
    booking requests the shop confirms, several shops, unanswered questions, the visitor's
    language, the weekly email; a web shop → contact), the contact page (`/kontakt`: our own
    chat, opened by a `data-chat-open` button, and an address: since 2026-12-31 the support address of our company details (owner area, `GET /company`, was `NEXT_PUBLIC_CONTACT_EMAIL`), with the company line and the legal pages' links in the footer;
    no form of our own, so no personal data on the site), the security headers (above), the
    image's build argument for our chat key. Still open before it goes
    live: the brand and domain, the texts' proof (phoneneed.se's numbers, with its agreement),
    our own chat-only shop and its key (`NEXT_PUBLIC_CHAT_KEY`), the company details in the owner area
    (the support address: without it and without the chat the contact page has nothing to offer),
    the legal pages (M2). English later.
- **M2 Legal pages**: terms, privacy policy and the processing agreement (chatbot.md 4e, B7),
  linked from the website and signup. The links are built (2026-12-31): their addresses go in the
  owner area's company details (Billing screen), and the website's footer, the sign-in pages, the
  sidebar and the signup page ("By creating an account you accept the terms") show each once set.
- **M3 Demo-prep tool** in the owner area: the operator enters a prospect's website address,
  Tradeloom creates a **demo shop** (marked as a demo: never billed, never in the Shops
  screen's numbers or the statistics, deleted after a set time unless turned into a real shop),
  reads the site's pages into its knowledge, and opens its Try it chat. Today the same takes a
  hand-made signup and setup. Proposed design (2026-12-27):
  - **A demo is a real shop, marked**: a new column `Tenant.demoUntil` (both "a demo" and its
    expiry date), with no people in it. The operator opens its Try it chat from the owner area
    (which may read across shops), never by signing in as the shop.
  - **Hand-over, not a fresh signup**: when the owner says yes, **Hand over** takes their email
    and sends the existing team invitation (`team_invite`); they set a password and become the
    shop's Admin. Then `demoUntil` is cleared and the plan starts (trial included) through
    billing-service as for any shop; nothing is billed while it is a demo. The owner keeps
    everything they saw (services, read pages, the operator's tweaks): the bot they liked is
    the bot they get. A fresh signup with the demo's data copied across shops was rejected:
    complicated, and it loses the tested bot.
  - **Claude usage capped by what exists**: a **Demo** plan (data on the Plans screen, never
    offered at signup) with `chat` and a small allowance (about 50 answers), so the existing
    allowance stops answers at 100 % and shows the contact form. A demo gets no chat key and its
    chat stays switched off, so only Try it reaches it.
  - **Bounded**: a demo is deleted after 30 days unless handed over (a daily job; the operator is
    warned a few days before), at most about 20 active demos at once, and demos are left out of
    the Shops screen's numbers and the statistics.
  - To check after the first pilots: the demos' Claude cost in their usage statistics, and
    whether 50 answers are enough for a sales conversation.

### Soon after

- **M4 "Chat by …" link** in the widget, with a plan feature to hide it. Small.
- **M5 Website statistics** with a privacy-friendly tool (e.g. Plausible: no cookies, no
  banner): where visitors drop off between the website and a finished signup.
- The weekly summary email (chatbot.md L1) keeps customers and shows the value every week.

### Not now

- A self-serve demo for anonymous visitors ("enter your address, see your bot"): it converts
  well, but every try costs Claude usage and invites abuse; build it once direct sales show
  what works.
- A CRM: a spreadsheet or a free CRM is enough for the first 50 contacts.
- A blog, newsletter or marketing automation.

## Order

1. Brand name and domain (the user; shortlist kept outside the repository).
2. Company, terms and VAT (B7, the user).
3. M1 website with our own bot, M2 legal pages.
4. M3 demo-prep tool.
5. Phase 1: 5–10 pilots by outreach; chatbot.md L1–L4 alongside.
6. Case studies (phoneneed.se and the pilots), then paid plans, agencies and referrals (phase 2),
   M4 and M5.

Effort for what is built here: M1, M3 and M4 together about 3–5 days once the brand is decided;
M2's texts need a legal review.
