# CONTINUATION PROMPT — YourCMS (paste this at the start of the next session)

> Status as of 2026-12-10 (end of session 3, including the animation-runtime and Aurora
> showcase-theme increments). Do NOT re-do anything listed as COMPLETE.

## Read first (in this order)
1. `PROGRESS.md` — especially the "Session 3" section (document isolation ADR-018, header/footer
   builders, global styles editor, sitemap, stable ETag, the ValidationPipe array-DTO pitfall,
   and the GSAP animation runtime + normalize() data-loss fix).
2. `TASKS.md` — authoritative per-feature statuses.
3. `DECISIONS.md` — ADR-015 (public routes at API root; no 3101 app), ADR-016 (iframe canvas via
   the canonical renderer; native HTML5 DnD), ADR-017 (dashboard stack; palette via API; version
   re-sync after publish), ADR-018 (versioned shared documents + DTO array pitfall), ADR-019
   (trusted GSAP animation runtime; licensing; visibility contracts).
4. `KNOWN_ISSUES.md` (open gaps KI-3..KI-5, KI-7..KI-14, debt DE-1..DE-10) and `TEST_REPORT.md`.

## Environment (macOS 12.7 Intel — services DO NOT survive a machine reboot)
- Repo: `/Users/shaikjilani/Downloads/nextgencms/next-gen-cms`. pnpm 10.34.5 via corepack shim:
  `export PATH="$HOME/bin:$PATH"` in every new shell.
- Start everything with the verified startup scripts (idempotent; health-checks each component;
  logs to `~/.yourcms-dev/logs/`):
  ```bash
  ./scripts/dev-services.sh           # MySQL :3308 + Redis :6379 + API :4100 + Web :3100
  ./scripts/dev-services.sh --build   # force `pnpm build` first
  ./scripts/stop-services.sh          # ownership-verified stop (never touches foreign PIDs)
  ```
  Manual per-service commands remain documented in MORNING_REVIEW.md §1. NOTE: inside this
  coding-agent harness, launch `dev-services.sh` via the background-process tool (a plain bash
  call reaps its nohup children when the call returns); on a real terminal the scripts work
  as-is.
- `apps/api/.env` (gitignored): dev DB creds, JWT secrets, `SEED_*` (admin/owner/editor@yourcms.local),
  `PUBLIC_SITE_URL=http://localhost:4100` (the API serves public sites — ADR-015).
- Migrations: `cd apps/api && node scripts/migrations.mjs run`. Seed: `node dist/database/seed.js`.
- Builds: `pnpm build` (packages → API → web). Web typecheck: `cd apps/web && npx tsc --noEmit`.
- Verification: `node scripts/{renderer,api,media,theme,public,e2e,documents,animation,agency-theme}-check.mjs`
  (281 checks) + browser passes `node ~/.yourcms-dev/e2e/{verify-ui,verify-global-docs,
  verify-animations,verify-aurora}.mjs` (80 checks, screenshots land in `docs/screenshots/`).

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
- **Animation runtime (ADR-019)**: `packages/animation-engine` implemented — browser-safe helpers
  (`collectAnimationConfigs`, `hasAnimations`, `animationElementId`, `buildAnimationTags`) + the
  served runtime IIFE (`runtime/animation-runtime.js`, plain JS, no build step). All 16 schema
  presets animate through a fixed trusted table: entrances (`gsap.from`, on-load / on-scroll via
  ScrollTrigger `top X%` from `scrollStart`, `once` + reverse toggleActions), exits (fade-out /
  zoom-out), scrub-linked parallax + scroll-progress, stagger (children), text-reveal (idempotent
  word spans, textContent only), counter (numeric count-up), on-hover interactions. Assets served
  same-origin with content-hashed ETags + 304s: `/animation-runtime.js`, `/vendor/gsap.min.js`,
  `/vendor/ScrollTrigger.min.js` (gsap@3.15.1, Standard "no charge" license — verified, recorded
  in ADR-019). `PublicRenderService.applyAnimationRuntime()` injects config JSON + defer scripts
  before `</body>` in renderPage AND renderPreview, only when animated blocks exist. Builder
  canvas: iframe loads the same runtime (absolute API-origin URLs), every paint syncs
  `#yc-anim-config` + calls `YCAnimations.sync()`; inspector Animation section has "▶ Replay
  preview" (event bus `yourcms:anim-replay`) + "Remove". Contracts browser-verified:
  reduced-motion → nothing initialized, content visible; served HTML has NO inline hidden states
  (visible without JS); no duplicate init (`data-yc-anim-init` marks); failure-safe clearProps.
- **CRITICAL fix**: `PageContentService.normalize()` no longer silently replaces invalid content
  with an empty document — invalid saves now throw 400 INVALID_CONTENT (was data loss on ANY
  schema-invalid save; regression-checked in animation-check).
- **Aurora animated agency theme** (`themes/aurora/theme.json`, session 3 part 3): second bundled
  theme; distinct editorial design system (warm paper / ink-violet / aurora violet-coral-amber
  gradients / serif display type / dark footer / glass+transparent navbars); 2 layouts; 4 pages
  with inline `content.blocks` (the manifest-supported override in `generatePageContent`) carrying
  17 animated blocks — text-reveal hero, staggered service cards, counter stats, reveal quote
  band, scrub parallax band, hover lifts/scales, section reveals. Verified: agency-theme-check
  39/39 (offline strict validation of all 49 block ids + slots + presets; API install/publish/
  injection) + verify-aurora 14/14 (real Chrome: animations run, reduced-motion skips, builder
  canvas plays 17 blocks, zero errors). Screenshots 18–21 in `docs/screenshots/session-3/`.
  GOTCHA: ThemeCatalog scans `themes/` once at boot — restart the API after adding themes.

## NEXT TASKS — priority order

### P1-B2. Reusable components + section library (KI-3) — NOW THE TOP PRIORITY
- `reusable_components` table exists. API: CRUD + usage info; builder: "save selection as
  component", insert from library; insertion modes: independent copy (simple) and linked
  reference (needs a `component-ref` block + renderer resolution against PUBLISHED component
  versions — decide and document semantics; draft edits must not change public sites).
- Starter section library (heroes/features/pricing/testimonials/FAQ/CTA…) as seeded component
  rows using canonical blocks.
- Extension: `GET /sites/:siteId/reusable-components` etc. follow the established module pattern
  (guard + SiteContext + permission + audit); builder library panel gets a "Components" tab.

### P1-B3. Animation polish (KI-14) — after reusable components
- (Showcase theme DONE — `aurora`, session 3 part 3; use it as the pattern for further themes.)
- Pinned sections / horizontal-scroll sections (runtime: ScrollTrigger `pin` + scrub — keep
  content visible without JS and honor reduced motion).
- Inspector: pause/reset controls; simple sequence timeline where practical.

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
- ≥4 more distinct themes (corporate, restaurant, education, portfolio, blog…) — `atlas` (SaaS)
  and `aurora` (animated agency showcase) are done; each new theme a validated `theme.json` with
  its own tokens/layouts/page structures; `scripts/agency-theme-check.mjs` is the template for
  per-theme checks; desktop+mobile screenshots. REMEMBER: restart the API after adding a theme
  directory (ThemeCatalog scans `themes/` at boot only).
- SEO audit dashboard (KI-13): endpoint + UI reporting real issues (missing/duplicate titles,
  alt text, heading hierarchy, broken internal links, oversized images); no fabricated scores.
- Navigation menus (KI-3): decide menus API vs navbar `links` prop; implement + UI if chosen.
- Performance (KI-12/DE-6): wire Redis for public render caching keyed by the stable ETag;
  `scripts/dev-services` one-command startup for macOS; profile editor with a 200+ block page.
- Security sweep (Phase 27 list) + `pnpm audit`; add negative tests to documents-check/e2e-flow.
- Playwright migration of the four puppeteer scripts into `tests/e2e` when that workspace exists.

### P2 (only after P1): billing/quotas enforcement + UI, super admin UI, domain verification
flow, product landing page.

## Working rules (unchanged)
- Preserve the frozen architecture: JSON content, one canonical block registry (server-side;
  palette via API), renderer emits semantic HTML without React, multi-tenancy mandatory, no user
  JS, iframe canvas stays (ADR-016).
- Never reset the DB, never commit `.env`/secrets, never fabricate results; update
  PROGRESS/TASKS/DECISIONS/KNOWN_ISSUES/TEST_REPORT after every increment; keep all eight check
  suites + three browser passes green; leave the app runnable; commit checkpoints in git.
- After API changes: `cd apps/api && npx tsc -p tsconfig.build.json`, restart `node dist/main.js`,
  re-run relevant suites. After web changes: `npx tsc --noEmit && npx next build`, restart
  `next start -p 3100`.
- DTO reminder (ADR-018): never type a DTO property as `SomeType[]` under the global
  ValidationPipe — use `unknown` + `@IsArray()` and validate content in the service.