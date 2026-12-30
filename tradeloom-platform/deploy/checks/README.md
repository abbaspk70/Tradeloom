# Live checks

Browser checks of the live site after a deploy (docs/deploy.md → Updating, and the
`deploy-checker` agent in `.claude/agents/`). They run on the Mac with Google Chrome, never on
the server, and change nothing in the shop's data. Run from the repository root:

```bash
node tradeloom-platform/deploy/checks/public.mjs [/api/new/route PUT:/api/other …]   # no sign-in; METHOD: for a PUT, PATCH or DELETE route
node tradeloom-platform/deploy/checks/shop-widget.mjs ["text"]       # the live shop's website
node tradeloom-platform/deploy/checks/signed-in.mjs [--upload]       # as the test shop
```

| Script | Checks |
|---|---|
| `public.mjs` | `/api/health`, the main pages (200), each route given answers 401 without a sign-in, the pages' security headers, nothing blocked on login and signup, the widget script loads on another site, the dashboard cannot be framed |
| `shop-widget.mjs` | phoneneed.se shows the chat button, it opens with the greeting, its logo loads, no widget script error; with a text, the served widget script contains it (a widget change). Sends no message |
| `signed-in.mjs` | Signs in as the test shop through the login page and opens every main screen: nothing blocked by the security policy, no page error, no failed request, the chat preview draws, the chat stays off. `--upload` also uploads one small image straight to Cloudinary without saving it: it shows as unused in the test shop's Image storage after a day; delete it there |

- The test shop's email and password are read from the Mac's Keychain (service
  `tradeloom-live-test-shop`, docs/deploy.md → The test shop); never in this repository.
- `TRADELOOM_SITE`, `SHOP_SITE` and `CHROME_PATH` override the addresses and the browser.
- Exit code 0 when every check passed, 1 when one failed, 2 when the Keychain item is missing.
- A route a deploy removed is checked in the gateway's log, not here: without a sign-in it may
  still answer 401 through a route with a path parameter.
