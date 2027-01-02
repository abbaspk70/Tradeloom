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
    services list (200), 1,000 answers. Chat Pro: the same with room for a long price list
    (2,000 services) and 3,000 answers (decided 2027-01-02: no catalogue without store sync,
    billing.md § 3). The full plan (store sync, trade-in) is not sold on the site: "Have a web shop?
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
  - **Built 2026-12-31** (owner area → Demos, `/owner/demos`; English like the rest of the owner
    area): New demo takes the website (https) and an optional name (empty: the host without
    `www.`) and makes the shop in auth-service (`DemoService`: approved, no people,
    `demoUntil` = now + `DEMO_DAYS` (30), the Demo plan's features and messages; at most
    `MAX_ACTIVE_DEMOS` (20), 409 `demoLimit`; the plan `demo` is made by the migration
    `20261231180000_demo_shops`, never offered, 409 `demoPlanMissing` if deleted); billing-service
    gets `demo_created` and makes its subscription `free` on the Demo plan. chat-service
    (`ChatDemoService`) makes the website and its `www.` twin the chat's Allowed websites (a site
    redirects one to the other; chat off, Swedish) and reads its sitemap (`/sitemap.xml`, at most 50 pages), else the home page. Since 2026-12-31 the 50 pages are the shop's own (the sitemap's pages, collections and other kinds (a theme's model pages) before its posts and products; product, cart, checkout and account pages and files left out, home page first, articles and guides last, then shorter addresses), and for a Shopify or WooCommerce store (found from its sitemap) the live product search (chatbot.md § 11) is switched on, so the bot answers product questions from the store instead of product pages; the first pilot store's 50 slots had gone to old spare-part pages. The demo's screen
    lists the pages with their state, has Try it (the shop's own Try it card on the demo's route)
    and Read the site again (which deletes the pages it would not choose now and reads the others again). **Hand over** (an offered plan, the owner's email and name) replaces
    any open invitation with a `team_invite` as Admin and tells billing-service the plan
    (`demo_plan_chosen`: the subscription waits `pending` on it, the demo keeps the Demo plan's
    features); accepting the invitation clears `demoUntil` in the same transaction, makes the
    person the shop's owner and queues `tenant_approved`, which starts the plan (trial while
    payments are on) as for an approved signup. **Delete** asks first; tenant-service deletes the
    shop (cascades). tenant-service's retention worker (every 6 hours) deletes demos past
    `demoUntil` without an open invitation. Demos are left out of the Signups and Shops lists and
    the Billing screen's state counts until handed over. Every demo route checks the shop is a
    demo (404 `demoNotFound` otherwise), so they never reach a real shop.
  - Still open: the warning to the operator a few days before a demo is deleted (the list shows
    the days left instead); a lost `demo_plan_chosen` or `tenant_approved` event leaves the
    accepted shop on the Demo plan until the operator changes its plan on the Shops screen.
  - **Rule for reading shops' websites (decided 2027-01-01).** A paying shop's services and
    prices in Tradeloom are the source of truth (a chat-only shop imports them by CSV); reading
    its website is a fallback, and for a demo it only has to be good enough for a sales meeting.
    The reader and the bot get changes that help every shop (struck-through prices, an empty
    reply asked again, follow-ups, the home page for a shop without a profile, repairs sold as
    store products: a common way of running a shop), never workarounds for one site's setup: no
    reading of product options (gigamex, option A below), booking apps (lagamobil, cykelverket)
    or product pages a store hides from its own search (phonecare), and no new bot rules for
    odd layouts (each one costs a paid answer test and can break another: the repair-product
    rule once quoted a test store's campaign price). When a site's prices cannot be read, they
    are put into Tradeloom: option C (a price import on the demo's screen, reusing the chat-only
    shops' service import), built when a demo for such a shop matters to a sale. The firewall
    message (primemobile, built the same day) is only wording on the screen. Footer text once per site
    (item 5 below) is optional: general, but it helped one site so far.
  - Still open, seen on the first three demos (2026-12-31):
    - **Repair prices held as store product options.** gigamex.se (WooCommerce, no products for
      sale, only repairs) has one product per model at 0 kr whose real prices are add-on options
      on the model's page (Skärmbyte G-Basic +1 690 kr … G-Original +4 190 kr, Backstycke
      +1 899 kr). The live product search sees 0 kr, the page reader drops form option labels,
      and the prompt says a product price is never a repair price, so "what does an iPhone 15 Pro
      screen cost" gets no price. Options: (A) when a search hit is such a repair product (0 kr
      with options), read its page live and answer with the options (about a day; a prompt
      change, so the paid answer test is run again on the server, with the user's OK); (B) keep
      option labels in the page reader, so the model pages read as knowledge give the prices
      (half a day; only the 50 pages read); (C) a CSV price import on the demo's screen (the
      operator types or copies the prices). Decided 2027-01-01: C, when needed (the rule above);
      not A or B. **C built 2027-01-02**: the Demo screen's **Prices** card imports a CSV file
      as the demo's own services (the chat-only shops' import: Service, Category, Price, Price to,
      From price, Time, Description, Link; the dry run first; `GET /owner/demos/:id/services`,
      `POST /owner/demos/:id/services/import`, refused for a shop that is not a demo), exported
      again with Export CSV. Demos are chat-only shops, so each row is a `chat_service` fact at
      once, which the bot answers from before the pages; they stay with the shop after the
      hand-over, as its own list it can edit. The prices are typed or copied by the operator from
      the live site (the booking app, the product options): never read by code. Imported 2027-01-02 from the
      live sites' own data (copied once, not read by Tradeloom): gigamex, 141 repair products,
      one service per model with every option's price in its description (from the lowest
      repair price); lagamobil, 193 of its booking app's 1 289 models at first (the 200
      services limit), then all 1 237 with prices the same day once the demo plan gave 2 000
      (billing.md § 3; the 50 without prices, MacBooks and laptops, left out; new brands named
      with the brand first, "Laga OnePlus 13R"; imported in 4 s), one service per model with
      its repairs and the screen's qualities, at the prices shown that day (its Christmas
      sale: 50 % on iPhone screens and batteries). Checked with 6 questions (iPhone 15 Pro Max
      screen and its qualities, Galaxy S24 battery, Galaxy A12 screen, OnePlus 13R screen,
      Redmi Note 14 charging port): all 6 right. primemobile dropped (its demo to be deleted).
    - **Guides crowd out repair pages.** lagamobil.se's 50 slots: the brand repair-price pages,
      FAQ, price guarantee and contact are in, but about 30 go to troubleshooting guides
      (`/guider/…`, `/blogg/`), sorted with the repair pages by address depth, so model pages
      deeper down may be left out. Fixed 2026-12-31: articles and guides (`/blogg/`, `/guider/`,
      `/nyheter/`, …) are read after the shop's other pages.
    - **Prices inside a booking app.** lagamobil.se's price per model
      (`/reparationer/?selected=repairs/Apple/iPhone-17-Pro-Max`) is drawn by JavaScript in an
      iframe from its booking site (boka.lagamobil.se, a WordPress booking plugin loading the
      repairs through `admin-ajax.php`); the HTML holds only the model menu, so the page reader
      sees no prices. Only 5 of its 108 facts carry prices (the FAQ's "from 999 kr", water damage
      899 kr, the battery page's table per model). Reading it would need a browser that runs the
      page's scripts or a reader for that booking plugin; option C above covers it too.
    - **Old prices read as a price range.** teknikpunkten.se shows each repair with its price
      and the old price struck through (a `line-through` class, not `<del>`); the page reader
      keeps both as plain text, so the bot answered "back glass 1 250 kr, up to 1 750 kr" where
      the price is 1 250 kr. Fixed 2026-12-31: the page reader (every shop's web pages) marks
      struck-through text (`<del>`, `<s>`, `<strike>`, a `line-through` class) as
      `[struck through, no longer valid: …]`.
    - **Model pages ranked after blog posts.** Its 76 model pages are in a custom sitemap
      (`device-sitemap.xml`), which `orderDemoSitemaps` ranks after the 17 blog posts, so 49
      models were left out (iPhone 11, 13 Pro, 14, 15 Pro Max, …). Fixed 2026-12-31: other
      sitemaps before the blog's; with 76 models the 50 slots still hold only some of them.
    - **Sites behind a firewall that blocks servers.** primemobile.se (Cloudflare) answers every
      request from the live server with its block page ("Attention Required!", 403), with our
      reader's name and with a browser's alike, while the same pages open from a home
      connection: Cloudflare refuses the server's network (a hosting provider's addresses). Not
      worked around (no other networks or disguises). Fixed 2027-01-01: a 403 or 503 from
      Cloudflare (its `server` or `cf-ray` header) is named on the page ("The website's
      firewall (Cloudflare) refused the reader … a rule that skips the checks for the user agent
      …"), on the demo's screen and a shop's web pages alike, and keeps the page's last text
      (such blocks come and go). Like every page read error it is English on a Swedish screen.
      For a demo of such a site: option C.
    - **A slow sitemap is skipped.** datorreparation.se's `page-sitemap.xml` (189 pages, made
      on request by Yoast) takes 14 s from the server, over the reader's 10 s, and a child
      sitemap that cannot be read is left out silently: the demo read no home page and no
      `/priser/`, only category and tag pages, and answered "what kind of business do you have"
      with "my information doesn't describe it". Fixed 2027-01-01: a sitemap may take 30 s, a
      child sitemap that cannot be read is logged (`chat_child_sitemap_unread`), and a demo
      always reads its home page.
    - **No description of the shop.** A demo has no business profile, so "what do you do",
      "which services" and "do you have a shop in Stockholm" depend on a search hit (phonia.se,
      bikepath.se answered wrong first and corrected themselves). Fixed 2027-01-01: without a
      business profile the home page's first part is among the bot's basic facts.
    - **Repair products' prices not used.** phonia.se sells repairs as store products ("Laga
      iPhone 15", 1 099 kr) and the bot said it had no price: the rule "a product price is never
      a repair price". Fixed 2027-01-01: a product whose title names a repair is that repair's
      price (a service fact still wins), and the store search gives each product's description
      (phonia keeps the model's price list and the shops' hours there). Still open: phonecare.se's
      repair products ("Samsung Galaxy S22 Batteribyte", 739 kr) are hidden from its own store
      search and spread over 9 product sitemaps, of which a demo reads 5; gigamex's option A.
    - **Agent test of the demos, 2027-01-01** (8 questions each, asked through chat-service's
      Try it channel on the server and graded against the live sites; 10 demos, 58 of 80 right
      or honestly unknown): phonecare 1, gigamex 4, phonia 4, teknikpunkten 6, bikepath 6,
      datorreparation 6, hothelp 7, lagamobil 8, cykelverket 8, teknikfix 8. What failed, most
      often first:
      1. *Page choice*: phonecare's 50 slots all went to category and spare-part pages (no home,
         contact, FAQ, about or send-in page: its pages sitemap has 233 entries and those come
         last); phonia read `/test/`, `/tack/`, footer and campaign pages but none of its
         `/product/` repair pages, which hold every price and the shops' hours; datorreparation
         read old model and checkout pages before its current price pages. Fix (small, no prompt
         change): the pages a visitor asks about first (home, contact, about, FAQ, prices, shops,
         warranty, sending in), junk left out (test, thank-you, footer parts, checkout steps).
         Fixed 2027-01-01 (`demo-pages.ts` KEY_PAGE, JUNK_PAGE).
      2. *Repair prices sold as store products* ignored (phonia, datorreparation: the search
         finds "iPhone 13 Skärmbyte – Soft OLED", the prompt rule drops it; phonecare's repair
         products are hidden from its store search). Fixed 2027-01-01 but phonecare (above).
      3. *Follow-up questions* ("how long does it take?") searched without the subject before
         them; bikepath's bot took back a right answer when the new search found nothing.
         Fixed 2027-01-01: searched with the subject before, an answer from the facts kept.
      4. *An empty reply* (gigamex, and bikepath's earlier "price list"): the model ended
         without text (695 output tokens, not the limit), the question was saved and nothing
         else; the widget shows its error text. Affects every shop. Fix (small): log the stop
         reason and ask once more for a text answer. Fixed 2027-01-01: logged as
         `chat_empty_answer` and asked once more, without tools.
      5. *Text only in the footer* (hothelp's weekend hours) is never read: the reader drops the
         footer on every page. Keep the home page's footer once. Built 2027-01-01 (`withHomeFooter`):
         the home page keeps the site's footer once, at its end.
      6. Prices in product options (gigamex) and in booking apps (lagamobil, cykelverket):
         option C above.
      Rerun 2027-01-01 after the page choice, the same 24 questions: phonecare 1 → 5 (contact,
      hours, screen time, sending in now found), datorreparation 5 → 6 (opening hours), phonia
      4 → 4; no empty reply. Every miss left is a repair price held as a store product
      (phonecare's not-purchasable Shopify products, phonia's and datorreparation's WooCommerce
      products) or phonia's shop hours, which are only on those product pages: item 2.
      Rerun 2027-01-01 after the repair-product change (974bb3e), the same 24 questions:
      datorreparation 6 → 7 (the iPhone 13 screen: both store products, 999 and 599 kr; left:
      the PS5 Hall Effect joysticks), phonecare 5 (its repair products hidden from its store
      search, as expected), phonia 4: its store search needs every word to match and its repair
      products say "Byt Skärm", so "skärmbyte iPhone 13" finds nothing while "iPhone 13" finds
      "Laga iPhone 13" with the price list and the shops' hours. Fixed 2027-01-01: when every
      word finds nothing, the store search tries the model alone once (answer test v25).
      After its deploy (ab8efe2) phonia 4 → 7: the iPhone 13 screen (899 / 1 299 / 2 599 kr), the
      iPhone 15 battery (799 kr) and the iPhone 14 rear camera (1 199 kr, the lens 399 kr) from
      its repair products, each as on the site. Left: the Sollentuna shop's hours, only in those
      products' descriptions after the price list (the bot searches its facts for hours, not the
      store).
      **Full rerun 2027-01-01 evening** (e5b7594 live: repair products, the model-alone search, the
      home page for a demo without a business fact; the same 80 questions, graded against the
      live sites): **73 of 80** (was 58). phonecare 1 → 8 (its S22 repair prices 739 / 2 339 /
      649 kr, the address and hours, sending in: checked on the site), bikepath 6 → 8,
      datorreparation 6 → 8 (the opening hours now found), teknikfix 8, cykelverket 8,
      teknikpunkten 6 → 7, hothelp 7 (weekend hours only in the footer: item 5), lagamobil 8 → 7,
      gigamex 4 → 6 (no empty reply; iPhone 13 prices only in product options: option C),
      phonia 4 → 6 (the Sollentuna hours: item above). Three answers right in the morning are
      now misses, to look into before those links are sent: phonia's warranty follow-up after a
      battery question ("not stated"; the garanti page says 7 days on batteries), teknikpunkten's
      sending by post ("doesn't describe how"; the site does: a registered letter, the customer
      pays postage to the shop) and lagamobil's iPhone 15 Pro Max screen ("no price"; its FAQ
      says from 3 990 kr). Fine to send a link now: phonecare, bikepath, datorreparation,
      teknikfix, cykelverket, hothelp; after the three misses: phonia, teknikpunkten, lagamobil;
      gigamex after option C (imported 2027-01-02); primemobile dropped.
      Why the three misses (looked into 2027-01-01, the searches replayed on the live facts; every
      fact is still there): phonia and teknikpunkten are the search's ranking. A word in a fact's
      title counts 3 however common it is, so "iPhone", in dozens of page titles, drowns the
      word that matters: "garanti batteribyte iPhone" (the follow-up with its subject) puts the
      warranty page 17th, past the 12 results; "send iPhone by post repair" puts the postal
      terms 104th of 104 ("skicka iPhone post reparation" 86th). Weighting each word by how few
      facts hold it (ln((facts + 1) / (facts with the word + 1))) puts the postal terms 1st for
      every wording and the warranty page 11th (still 17th for "hur lång garanti batteribyte
      iPhone"). lagamobil is the model: its FAQ with "från 3 990 kr" was 6th–9th in the results,
      but the store search's iPhone 15 Pro Max page (prices in a booking app, none on the page)
      made it answer "no price". **Built 2027-01-01** (not yet deployed): the weighting in
      `KnowledgeSearch` (`wordWeights`). Answer test v26 (phoneneed, 92 cases × 3, with the
      sample store and pages, graded by hand): 266 of 276 pass the fixed checks, no answer
      misses a fact its case expects; the failures match the live code's on the same cases
      (baseline, 11 store and form cases × 3: 3 failures, v27 with the weighting: 3). A prompt
      line for lagamobil (a price in the shop's facts wins over a store page without one) was
      tried in v26 and dropped: it made every iPhone 13 battery answer mention the 299 kr spare
      part (product-vs-repair 0 of 3; 3 of 3 without it); lagamobil waits for option C. With the
      weighting, asked through the same code: phonia's warranty follow-up 3 of 3 (7 days);
      teknikpunkten's sending by post 2 of 3 (the miss searched only kind faq, which leaves out
      web pages, then a word the page lacks). Built 2027-01-01: kind faq finds web pages too (the
      shop's questions and answers first on a tie). Answer test the same day: teknikpunkten's
      sending by post 3 of 3 (a registered letter, the customer pays, back by registered letter
      for 85 kr), phonia's warranty follow-up 3 of 3; phoneneed's 92 cases once each with the
      sample store and pages: 88 pass the fixed checks, the 4 misses are cases that also missed
      in v26 (one an empty reply in the runner, which does not ask again as the live answer does).
- **M3b Demo link by email** (proposed 2027-01-01; the link and page built 2027-01-01, the emails wait for the domain): the prospect tries their own bot
  from a link in an email, without a meeting or a call. Today only the operator can open a demo
  (Try it in the owner area, behind the super admin's sign-in, whose menu lists every shop), so
  a visit would mean handing over that session and a call can only read answers aloud.
  - **The email**: written and sent by the operator from their company address, one shop at a time
    (5–10 in phase 1), never through Brevo: cold emails marked as spam would hurt the sender that
    carries password resets, leads and trade-in emails. To the business's own address on its
    website (info@, kontakt@), never an owner's personal one; only to companies (aktiebolag,
    handelsbolag): a sole trader (enskild firma, allabolag.se shows the form) counts as a private
    person and needs consent first, so gets a call or a letter instead. Every email says who it is
    from (the company details, once they exist) and has a plain "reply no thanks and we will not
    write again"; a no is kept in the operator's own list. Checked by a lawyer with M2 before the
    first send (B2B email rules, the Marketing Act, GDPR's legitimate interest for a role address).
    A template in Swedish, in the operator's own words, kept outside the repository with the
    brand work.
  - **The link**: one per demo, made on the demo's screen (Make link, Copy, Switch off); a random
    secret in the address (32 bytes, stored only as its hash, as the chat keys), so only someone
    with the link reaches it. It stops when switched off, when the demo is deleted, and on
    hand-over. The page is public: noindex, the standard headers, rate-limited per IP as the
    widget is, and the answers stay capped by the Demo plan's allowance (50 a month), so a
    forwarded link cannot run up a bill.
  - **The page** (the shop's language, Swedish first; every number and name from the API):
    what it is ("a chat assistant set up for <shop> from your own website: ask it what your
    customers ask"); the chat in the shop's own look (the widget's preview, as on the Look tab)
    with 3–4 suggested questions the operator picks from ones it answers well; what it read (its
    pages, and that prices entered in Tradeloom make it more exact); what happens when it does not
    know (the contact form and the lead it makes, shown with a sample); the plan's price from
    `GET /plans` after three months free (decided below); and **I want this**. Nothing else of the dashboard.
  - **I want this asks the operator, never hands over by itself**: a link can be forwarded, so
    anyone holding it could otherwise claim the shop. The form asks name, email, phone and a
    message; the request is shown on the demo's screen and emailed to the operator's support
    address (`EmailOutbox`, as other emails), and the operator checks it is the owner and uses
    Hand over, which exists.
  - **Who engaged**: the demo's screen shows when the link was first and last opened and the
    conversations through it (a channel of their own, `demo_link`, beside `try`), so the operator
    follows up knowing what the owner asked.
  - **Which demos**: only those that answer well (the 2027-01-01 test: 8 of 11); gigamex,
    primemobile and phonecare only after option C.
  - **Where it lives**: chat-service (it owns the demos' pages and answers): the link's hash and
    state, the interest requests, the `demo_link` channel; public gateway routes (the page's data,
    ask, I want this) that check the secret before anything else and are listed as public in the
    deploy checks; the page in the frontend outside the dashboard. The widget's and the Try it
    channel's answer code is reused: no new bot rules, so no answer test.
  - **Personal data** (personal-data.md, updated when built): the interest request (name, email,
    phone, message) to reach the prospect, and the questions asked through the link (the
    prospect's own words); both go with the demo (30 days, or on delete); on hand-over the
    request is deleted, the conversations stay as the shop's own.
  - **Decided 2027-01-01**: the page offers three months free (the pilot offer, Phase 1 step 4),
    then the plan's price from `GET /plans`.
  - **Decided 2027-01-01**: the emails go from a company address on the product's own domain,
    never a personal mailbox, so sending waits for the brand and the domain (M1); the page is
    built without references to other shops (Phase 1 step 5), which may be added later with
    each shop's written agreement.
  - Effort: about 1½ days (the link and page about a day, I want this and the opened / asked view
    about half a day).
  - **Keep 30 days from today** (built 2027-01-01): the demo's screen keeps a demo whose link
    waits to be sent (the emails wait for the domain, and every demo is deleted 30 days after
    it was made). It sets the end 30 days from today and never shortens it, so pressing it
    twice gives no more and a demo is never kept more than 30 days past the operator's last
    decision (personal-data.md).
  - **Built 2027-01-01** (not yet deployed): the demo's screen has a Demo link card (Make link: the
    address `/prova#<secret>` shown once with Copy, Make a new link replaces it, Switch off; up to
    four questions offered on the page, kept as the demo's chat suggestions; the I want this
    requests with mailto and tel links; the last 50 questions asked through the link; when it was
    first and last opened). The secret is in the address's fragment, so it never reaches a server
    log; the page posts it to `POST /api/demo-link/page | ask | interest` (public, `DemoLinkController`,
    limited per IP: the page 20 a minute, asking and I want this as the widget's message and
    lead). The page (`tradeloom-frontend` `/prova`, noindex, the sign-in pages' frame, Swedish
    or English by the reader's choice): the shop's name, what it is, the chat in the shop's name,
    logo, colour and greeting with the suggested questions, a note where the website would show
    the contact form, three months free then the cheapest offered plan's monthly price, how it
    works, the pages it read, and I want this in a dialog (name, email, phone, message; at most
    20 per demo, 409 `demoInterestLimit`). A request is emailed to every active super admin in
    their own language (`demo_interest_alert`, linking to the demo's screen) rather than a support
    address, which does not exist until the company does. A link stops at once when switched
    off, replaced, past the demo's 30 days, or the shop is handed over or deleted (404 `demoLinkNotFound`); the daily
    retention job deletes a handed-over demo's link and requests. The contact form is a note in
    the chat, not a working sample: a sample would store a lead from a prospect.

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
