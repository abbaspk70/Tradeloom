# Gateway hardening and test gaps

Found in a codebase sweep on 2026-11-08. Lint is at zero, there is no `console.*`, every
update by id checks its tenant first, and every `.message` read outside `getErrorMessage`
is an API's own error text. What remains is listed below, most important first.

## Gateway (security)

| # | Problem | Approach | Effort |
|---|---|---|---|
| H1 | ~~**No rate limit** on login, signup, forgot/reset password and refresh~~ | **Fixed 2026-11-08:** `@nestjs/throttler` (`throttle.ts`): 600 a minute per IP on every route, 10 on the password and token routes, 30 on refresh, `/health` exempt; `TRUST_PROXY` (compose and `.env.example`) for proxies. Per IP only, not per e-mail; in-memory counters (Redis storage when the gateway runs more than once). Throwaway stack: the 11th login is 429 with `Retry-After`, a forged `X-Forwarded-For` gets no new budget, with `TRUST_PROXY=1` each client IP has its own. | S |
| H2 | **CORS falls back to `*`** when `CORS_ORIGINS` is unset, with `credentials: true`. | Required in production (fail at start, root rule 10); the dev default stays `http://localhost:4010,http://127.0.0.1:4010`. | S |
| H3 | **No security headers** (`X-Content-Type-Options`, `Strict-Transport-Security`, frame options). The gateway serves JSON only, so the gain is small. | `helmet()` in `main.ts`. | S |
| H4 | **A 50 MB body limit on every route**, for the CSV imports. Any endpoint accepts a 50 MB JSON body. | 1 MB by default; 50 MB only on the import routes (`/entities/import`, `/nodes/import`, `/services/bulk-import`, `/service-templates/bulk-import`). | S |
| H5 | **`npm audit`: 2 high** in production dependencies: multer 2.0.0–2.4.0 (denial of service through a pending `fileFilter`) via `@nestjs/platform-express` 11.2.8, which pins `multer` to exactly 2.4.0. | **Not reachable (checked 2026-11-08):** no route takes multipart uploads (`FileInterceptor` is unused; imports are JSON), so multer never runs. An npm `overrides` entry for 2.5.0 does not work: npm removed multer from the tree instead (tried top-level and nested, lock entries re-resolved), so it was reverted. Fixed by the NestJS 12 upgrade (`@nestjs/platform-express` 12.4.0 uses multer 2.5.0), a major upgrade of every `@nestjs/*` package: its own step with a full build, tests and a stack run. Until then, a route that adds `FileInterceptor` must do that upgrade first. | M |

## Tests

| # | Problem | Approach | Effort |
|---|---|---|---|
| T1 | **auth-service has no spec** (358 lines): login, refresh-token rotation, reset tokens, password change. Its behaviour is checked only on throwaway stacks. | A unit spec with a typed Prisma stub: wrong password and unknown e-mail give the same 401, a used or expired refresh token is refused and rotation revokes the old one, a reset token works once and expires, a password change checks the current one. | M |
| T2 | **Untested sync code:** `mapping-sync.service.ts` (627 lines), `relationship-builder.service.ts` (554), `relationship-retry.service.ts` (448) and `html-to-richtext.util.ts` (291, a pure helper, which the testing rule says needs a spec). The characterization snapshot covers part of the data path. | `html-to-richtext` first (pure: headings, lists, links, nested marks, unknown tags); then the builder's GID resolution and the retry's give-up rules. | M |
| T3 | **node-service has no spec for `node.service.ts`** (473 lines; only `node-lists.spec.ts`), and the entity and node CSV imports have none (387 and 241 lines). | Tenant scoping of create, update and move, and the import's reference matching (`RecordIndex`). | M |
| T4 | **The frontend has no tests** and no test runner. Pure helpers (`service-csv.ts`, `custom-field-values.ts`, `parse-csv-file.ts`, `lib/tree.ts`) are checked only by browser runs. | Vitest for those helpers only (no component tests); a decision, since it adds a dev dependency. | S |

## Size

- `service-templates/page.tsx` is 734 lines, the largest screen (the split in
  [split-domain-services.md](split-domain-services.md) covered three others). Extract the
  template form and the options panel when the screen next changes.
