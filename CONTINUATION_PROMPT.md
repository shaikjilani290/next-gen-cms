# CONTINUATION PROMPT — YourCMS (paste this at the start of the next session)

> Status as of 2026-12-10 (end of session 3). Do NOT re-do anything listed as COMPLETE.

## Read first (in this order)
1. `PROGRESS.md` — especially the "Session 3" section (document isolation ADR-018, header/footer
   builders, global styles editor, sitemap, stable ETag, the ValidationPipe array-DTO pitfall).
2. `TASKS.md` — authoritative per-feature statuses.
3. `DECISIONS.md` — ADR-015 (public routes at API root; no 3101 app), ADR-016 (iframe canvas via
   the canonical renderer; native HTML5 DnD), ADR-017 (dashboard stack; palette via API; version
   re-sync after publish), ADR-018 (versioned shared documents: draft/published pairs, revisions,
   publish endpoints, DTO array pitfall).
4. `KNOWN_ISSUES.md` (open gaps KI-3..KI-13, debt DE-1..DE-10) and `TEST_REPORT.md`.

## Environment (macOS 12.7 Intel — services DO NOT survive a machine reboot)
- Repo: `/Users/shaikjilani/Downloads/nextgencms/next-gen-cms`. pnpm 10.34.5 via corepack shim:
  `export PATH="$HOME/bin:$PATH"` in every new shell.
- Start services (skip any that answer on their port):
  ```bash
  ~/.yourcms-dev/mysql-8.0.31-macos12-x86_64/bin/mysqld --defaults-file=~/.yourcms-dev/my.cnf &   # :3308
  ~/.yourcms-dev/redis-7.2.7/src/redis-server --port 6379 --bind 127.0.0.1 --save '' --appendonly no &  # :6379 (optional; API doesn't use it yet)
  cd apps/api && node dist/main.js &        # API :4100 (rebuild first if API code changed)
  cd apps/web && npx next start -p 3100 &   # dashboard :3100 (rebuild first if web code changed)
  ```
- `apps/api/.env` (gitignored): dev DB creds, JWT secrets, `SEED_*` (admin/owner/editor@yourcms.local),
  `PUBLIC_SITE_URL=http://localhost:4100` (the API serves public sites — ADR-015).
- Migrations: `cd apps/api && node scripts/migrations.mjs run`. Seed: `node dist/database/seed.js`.
- Builds: `pnpm build` (packages → API → web). Web typecheck: `cd apps/web && npx tsc --noEmit`.
- Verification: `node scripts/{renderer,api,media,theme,public,e2e,documents}-check.mjs` (206
  checks) + browser passes `node ~/.yourcms-dev/e2e/{verify-ui,verify-global-docs}.mjs` (41 checks,
  screenshots land in `docs/screenshots/`).

## Already COMPLETE and VERIFIED (do not rebuild)
- Backend baseline (sessions 1–2): auth/JWT+refresh, RBAC, multi-tenancy, orgs, sites+domains+
  settings, pages (CRUD/drafts/revisions/optimistic locking/immutable publications/scheduled
  publish/preview tokens/slug redirects), media library, themes (catalog/install-preview/
  activation/slots/tokens), renderer (37 blocks, semantic HTML, injection-proof), public serving
  at API root (`/s/:slug`, `/preview/:token`, `/robots.txt`, `/media/*`, host fallback),
  `GET /api/v1/blocks/palette`.
- **Session 3 (ADR-018)**: `site_documents` + `site_document_revisions` tables (migration
  1700000001000, backfilled); `documents` module (service/controller: draft save with 409
  locking, publish, revisions, restore); themes slots/styles endpoints now draft-only with
  `POST /theme/slots/publish` + `POST /theme/styles/publish`; public renderer resolves ONLY
  published header/footer/styles; stable sha1 ETag (304 works, publish invalidates);
  `sitemap.xml` (host + `/s/:slug/sitemap.xml`, published+indexable only).
- **Dashboard (`apps/web`)**: auth screens, shell (sidebar/org+site switchers/⌘K/dark mode),
  overview, sites, 5-step create wizard, pages, theme library (+ slot publish controls), media
  library, site settings, account.
- **Visual builder**: page scope (`/builder/[pageId]`) AND document scopes
  (`/builder/header`, `/builder/footer`) via `BuilderScope`; iframe canvas through the real
  renderer; palette/layers/inspector (schema-driven, responsive overrides, animation config UI,
  lock); undo/redo; 2s autosave; 409 conflict modal; preview; publish (with version re-sync);
  revision history + restore; shortcuts; beforeunload guard.
- **Global styles editor** (`/sites/:id/styles`): all 7 token groups, per-token reset, save
  draft/publish/reset-all/import/export, live iframe preview, revision history.

## NEXT TASKS — priority order

### P1-B. Animation runtime (KI-6) — the big differentiator, config UI already exists
1. `packages/animation-engine` is a stub. Implement the trusted preset→GSAP mapping
   (`AnimationConfig {preset, trigger, duration, delay, easing, direction, distance, scrollStart,
   stagger, repeat, yoyo, once}` from shared-types; renderer already emits `data-anim` /
   `data-anim-trigger` attributes in `blockShell`).
2. Add `gsap` (+ ScrollTrigger) as a dependency; verify the license (GSAP is free under the
   standard "no-charge" license since 2025 — record the check in DECISIONS.md).
3. Serve a platform-owned runtime bundle from the API (e.g. `GET /animation-runtime.js` +
   vendor gsap files from node_modules dist, whitelisted static serving) — inject `<script defer>`
   ONLY into pages whose publication contains animated blocks. No user JS ever (product rule).
4. Runtime requirements: prefers-reduced-motion → skip/instant; content visible without JS
   (initial states set by JS only); no duplicate ScrollTriggers; cleanup; safe re-init after
   editor canvas updates; hover triggers for interactive presets.
5. Builder canvas: load the runtime in the iframe srcdoc so animations preview live while editing
   (must not interfere with selection/drag — verify pointer events).
6. Animation editor upgrades (master prompt Phase 4): preset gallery, play/pause/replay/reset
   preview controls, breakpoint enable/disable. Consider a `tests/` or script check asserting
   runtime files serve + reduced-motion attribute handling.
7. Build an animated showcase: extend/patch atlas (or a new theme) with animated hero/stagger/
   parallax blocks, verify in a real browser (screenshots + reduced-motion emulation via
   puppeteer `page.emulateMediaFeatures`).

### P1-B2. Reusable components + section library (KI-3)
- `reusable_components` table exists. API: CRUD + usage info; builder: "save selection as
  component", insert from library; insertion modes: independent copy (simple) and linked
  reference (needs a `component-ref` block + renderer resolution against PUBLISHED component
  versions — decide and document semantics; draft edits must not change public sites).
- Starter section library (heroes/features/pricing/testimonials/FAQ/CTA…) as seeded component
  rows using canonical blocks.

### P1-C. Forms (KI-5a) — entities exist (`forms`, `form_fields`, `form_submissions`)
- API: form CRUD + draft/publish (reuse the documents pattern), public submit endpoint (server
  validation, honeypot, rate limit), submissions list/detail/status, CSV export (guard against
  spreadsheet formula injection), notifications via the local mail adapter.
- Connect the `form` block (currently a placeholder) to a published form id; builder UI to pick
  the form; starter-content `/contact` should reference the site's first form once created.
- Browser E2E: publish page → submit form publicly → submission appears in dashboard.

### P1-C2. Collections (KI-5b) — entities exist (`collections`, `collection_fields`, `collection_entries`)
- API: collection schema CRUD, entries CRUD + draft/publish, public dynamic routes
  (list + detail by slug), SEO from published entries; renderer fills `collection-list` /
  `collection-entry` blocks from published entries only; inspector binding selector
  (controlled field references, no expressions).

### P1-D. Themes, SEO, quality
- ≥5 more distinct themes (corporate, agency, SaaS, restaurant, education, portfolio) — each a
  validated `theme.json` with its own tokens/layouts/page structures; test install+publish per
  theme; desktop+mobile screenshots.
- SEO audit dashboard (KI-13): endpoint + UI reporting real issues (missing/duplicate titles,
  alt text, heading hierarchy, broken internal links, oversized images); no fabricated scores.
- Navigation menus (KI-3): decide menus API vs navbar `links` prop; implement + UI if chosen.
- Performance (KI-12/DE-6): wire Redis for public render caching keyed by the stable ETag;
  `scripts/dev-services` one-command startup for macOS; profile editor with a 200+ block page.
- Security sweep (Phase 27 list) + `pnpm audit`; add negative tests to documents-check/e2e-flow.
- Playwright migration of the two puppeteer scripts into `tests/e2e` when that workspace exists.

### P2 (only after P1): billing/quotas enforcement + UI, super admin UI, domain verification
flow, product landing page.

## Working rules (unchanged)
- Preserve the frozen architecture: JSON content, one canonical block registry (server-side;
  palette via API), renderer emits semantic HTML without React, multi-tenancy mandatory, no user
  JS, iframe canvas stays (ADR-016).
- Never reset the DB, never commit `.env`/secrets, never fabricate results; update
  PROGRESS/TASKS/DECISIONS/KNOWN_ISSUES/TEST_REPORT after every increment; keep all seven check
  suites + both browser passes green; leave the app runnable; commit checkpoints in git.
- After API changes: `cd apps/api && npx tsc -p tsconfig.build.json`, restart `node dist/main.js`,
  re-run relevant suites. After web changes: `npx tsc --noEmit && npx next build`, restart
  `next start -p 3100`.
- DTO reminder (ADR-018): never type a DTO property as `SomeType[]` under the global
  ValidationPipe — use `unknown` + `@IsArray()` and validate content in the service.