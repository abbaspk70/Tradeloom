# Gateway hardening and test gaps

Found in a codebase sweep on 2026-11-08. Lint is at zero, there is no `console.*`, every
update by id checks its tenant first, and every `.message` read outside `getErrorMessage`
is an API's own error text. What remains is listed below, most important first.

## Gateway (security)

| # | Problem | Approach | Effort |
|---|---|---|---|
| H1 | ~~**No rate limit** on login, signup, forgot/reset password and refresh~~ | **Fixed 2026-11-08:** `@nestjs/throttler` (`throttle.ts`): 600 a minute per IP on every route, 10 on the password and token routes, 30 on refresh, `/health` exempt; `TRUST_PROXY` (compose and `.env.example`) for proxies. Per IP only, not per e-mail; in-memory counters (Redis storage when the gateway runs more than once). Throwaway stack: the 11th login is 429 with `Retry-After`, a forged `X-Forwarded-For` gets no new budget, with `TRUST_PROXY=1` each client IP has its own. | S |
| H2 | ~~**CORS falls back to `*`**~~ | **Fixed 2026-11-08:** `corsOrigins` (spec): the configured list; unset, the dev frontend outside production, a start-up error in production (checked with the built image). | S |
| H3 | ~~**No security headers**~~ | **Fixed 2026-11-08:** `helmet()` (nosniff, HSTS, frame options; `X-Powered-By` gone), checked on a throwaway stack. | S |
| H4 | ~~**A 50 MB body limit on every route**~~ | **Fixed 2026-11-08:** 1 MB by default (the largest stored text is 2.7 kB), 50 MB on the four import routes. Throwaway stack: a 2 MB body on `POST /entities` is 413, a 2.4 MB entity import of 3,000 rows goes through. | S |
| H5 | **`npm audit`: 2 high** in production dependencies: multer 2.0.0–2.4.0 (denial of service through a pending `fileFilter`) via `@nestjs/platform-express` 11.2.8, which pins `multer` to exactly 2.4.0. | **Not reachable (checked 2026-11-08):** no route takes multipart uploads (`FileInterceptor` is unused; imports are JSON), so multer never runs. An npm `overrides` entry for 2.5.0 does not work: npm removed multer from the tree instead (tried top-level and nested, lock entries re-resolved), so it was reverted. Fixed by the NestJS 12 upgrade (`@nestjs/platform-express` 12.4.0 uses multer 2.5.0), a major upgrade of every `@nestjs/*` package: its own step with a full build, tests and a stack run. Until then, a route that adds `FileInterceptor` must do that upgrade first. | M |
| H6 | ~~**auth-service signed tokens with a hard-coded secret** when `JWT_SECRET` was unset (`'your-super-secret-key-change-in-production'`), so anyone who read the code could forge an admin token~~ (found 2026-11-08 while writing T1) | **Fixed 2026-11-08:** `getOrThrow('JWT_SECRET')`; the built service stops at start without it (checked). Compose already required it (`${JWT_SECRET:?}`). | S |

## Tests

| # | Problem | Approach | Effort |
|---|---|---|---|
| T1 | ~~**auth-service has no spec**~~ | **Done 2026-11-08:** `auth.service.spec.ts` (19 tests: tokens and their payload, hashed storage, login answers, rotation, reset, password change, signup). Writing it found four faults, fixed: an unknown e-mail returned faster than a wrong password (it now runs bcrypt against a fixed hash); two refreshes with one token could both succeed (rotation by `deleteMany` count); two resets with one token likewise (claimed with `updateMany` where `used: false`, in the password transaction); a password change wrote the password and ended sessions outside a transaction. `uuid` (ESM-only, not loadable by Jest) replaced by `crypto.randomUUID`. Throwaway stack: same answer and similar time for unknown e-mail and wrong password, of two parallel refreshes one gets 200 and one 401, a password change ends open sessions. | M |
| T2 | **Untested sync code:** `mapping-sync.service.ts` (627 lines), `relationship-builder.service.ts` (554), `relationship-retry.service.ts` (448) ~~and `html-to-richtext.util.ts`~~. The characterization snapshot covers part of the data path. | **`html-to-richtext` done 2026-11-08** (15 tests). Every spec had mocked it because Jest could not load jsdom (ESM-only dependencies); `npm run test` now runs Jest with `--experimental-vm-modules`. The spec found four faults, fixed: the space between two marked words was dropped (`<strong>a</strong> <em>b</em>` → "ab", also a `<br>` between them), nested marks kept only the outer one and lost a link inside bold text, a link or unknown tag could sit outside a paragraph or a paragraph inside a paragraph (`<div><p>`, `<code>`), and a `<script>` left an empty paragraph. None occurs in today's content: all 961 stored descriptions convert exactly as before, so the store sees no change. Next: the builder's GID resolution and the retry's give-up rules, then mapping-sync. | M |
| T3 | **node-service has no spec for `node.service.ts`** (473 lines; only `node-lists.spec.ts`), and the entity and node CSV imports have none (387 and 241 lines). | Tenant scoping of create, update and move, and the import's reference matching (`RecordIndex`). | M |
| T4 | **The frontend has no tests** and no test runner. Pure helpers (`service-csv.ts`, `custom-field-values.ts`, `parse-csv-file.ts`, `lib/tree.ts`) are checked only by browser runs. | Vitest for those helpers only (no component tests); a decision, since it adds a dev dependency. | S |

## Size

- `service-templates/page.tsx` is 734 lines, the largest screen (the split in
  [split-domain-services.md](split-domain-services.md) covered three others). Extract the
  template form and the options panel when the screen next changes.
