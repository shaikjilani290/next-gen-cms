# YourCMS — Progress Log

> Read this first if execution was interrupted. Each phase entry ends with **Next task**.

## Environment (verified)
- Windows 11, Node v22.23.4, pnpm 10.34.5, git 2.56.
- MySQL 8.4.13 service `MySQL84` listening on **127.0.0.1:3308** (root password stored in `apps/api/.env` — not committed).
- Redis: no Windows service installed; project-local build started from `.tools/redis` on 127.0.0.1:6379 (start with `scripts/dev-redis.ps1`).
- Docker desktop NOT installed → Docker/Compose/Nginx configs are provided but not executed locally (marked PARTIAL).

## Phase 0 — COMPLETE
- Repository was empty. Architecture recorded in ARCHITECTURE.md / DECISIONS.md.
- MySQL reachable, Redis obtained and running, plan created.
- **Next task**: Phase 1 foundation.

## Phase 1 — COMPLETE (foundation, database, API boot)

- **Ports.** Another local app already owns 4000/3000, so this project uses **API 4100**, **web 3100**, **public renderer 3101** (recorded in `.env.example`, `packages/config`).
- **Workspace toolchain.** 10 shared packages compile to their own `dist` (turbo: `pnpm build`); the API compiles with `tsc -p tsconfig.build.json` to `apps/api/dist` and runs with plain `node dist/main.js` (no ts-node at runtime).
- **Database.** 55 tables created by migration `1700000000000-InitialSchema.ts` (`SELECT COUNT(*) FROM information_schema.tables` = 56 incl. `schema_migrations`).
  - `apps/api/scripts/emit-schema.ts` regenerates the DDL from entity metadata for review (captures queries, never touches the DB).
  - All composite indexes are class-level: property-level `@Index(name, [cols])` silently keeps only the first column (ADR-011).
- **API.** Boots clean: helmet, compression, cookies, CORS, versioning (`/api/v1/*`), Swagger at `/api/docs`, health at `/api/v1/health` -> `{status:'ok', database:'ok'}`.
- **Auth module** (register/login/refresh/logout/me/switch-org/sessions/password/email-verify) is wired and route-mapped.
- **Next task**: seed data, then sites/pages APIs.

### Phase 1 follow-up — verified
- **Seed** (`node dist/database/seed.js`): 3 users (super admin / owner / editor), 25 permissions, 5 roles, 4 plans, organization `studio`, `growth` subscription, website `studio`.
  - Credentials live in `apps/api/.env` (`SEED_*`), printed by the seed.
- **Runtime build order**: `pnpm build` = packages first, then the API (the API type-checks packages through their emitted `.d.ts`).
- **Timestamps** are stamped by `TimestampSubscriber` (strict MySQL has no column defaults) — never rely on DB defaults in new code.
- **Smoke-tested against the running API**: `POST /api/v1/auth/login` -> tokens, `GET /api/v1/auth/me` -> user + organizations, bogus bearer -> 401.
- **Process note**: `Start-Process -RedirectStandardOutput` captures nothing reliably here; run servers via `run_in_background` jobs and read with `job_output`.
- **Next task**: sites + pages API (revisions, publish, preview links).

### Phase 1.5 — build pipeline corrected (verified)
- Bug found: package `tsc` inferred a common source root, emitting `dist/<pkg>/src/index.js` while
  `main` pointed at `dist/index.js` — every workspace import would have failed at runtime.
- Fix: `rootDir: "src"` per package + ordered `scripts/build.mjs` (ADR-012). All 10 packages build;
  `require("@yourcms/block-registry")` loads 37 blocks, design tokens load.
- Errors bubbles: `PLATFORM default` on json columns -> handled by seeds using `DeepPartial`;
  `Nest can't resolve ... SiteMemberRepository` -> `TenantsModule` now exports `TypeOrmModule` (ADR-014).

### Phase 2a — sites (verified against a running API)
- `sites` module: list/create per organization, read/update/archive per site, custom domains
  (add/update/remove, hostname validation, unique), site settings groups, activity audit.
- Files: `apps/api/src/sites/{sites.module,sites.controller,sites.service,sites.dto,site-serializer}.ts`.
- Verified: list, create (`demo-launch`), get, add domain, editor blocked from `site:create` (403),
  unknown site id -> 404 (tenant isolation).

### Phase 2b — pages: drafts, revisions, publishing (verified)
- `pages` module: CRUD, optimistic locking (`expectedVersion` -> 409 `VERSION_CONFLICT`),
  autosave/manual/publish revisions (bounded to 100/page), publish into immutable
  `page_publications`, unpublish, scheduled publish (cron sweep every minute), restore revision,
  preview links (sha256-hashed tokens), slug renames that leave 301 redirects, and a validate endpoint.
- Validation runs the shared pipeline with the *real* block registry, so unknown block types and
  bad props are rejected with 400 `INVALID_CONTENT` before anything is stored.
- `scripts/api-check.mjs` (`pnpm api:smoke`) exercises the whole lifecycle with Node fetch.
  Result: 16/16 PASS (create, round-trip, stale-write 409, save v2, publish, revisions, preview,
  schedule, unknown block 400, delete 204, gone 404).

### Build/runtime notes learned the hard way
- PowerShell 5.1 `Invoke-WebRequest` returns empty content and prompts in NonInteractive mode here;
  use Node `fetch` (scripts/api-check.mjs) for API checks.
- A killed background job can leave its `node` child alive holding the port. Check
  `Get-NetTCPConnection -State Listen -LocalPort 4100` and stop the owning PID before restarting.
- The API now binds `API_HOST` (default 127.0.0.1) so IPv4 and IPv6 loopback both work.

### Phase 2c — media library + storage drivers (verified)
- `storage` module: `LocalStorageDriver` (path-traversal safe) and `S3StorageDriver`
  (S3/MinIO/R2/B2 via `@aws-sdk/client-s3`), selected by `STORAGE_DRIVER`.
- `media` module: multipart upload (busboy, hard byte cap), MIME allow-list, SVG-safe
  dimension probing with sharp, per-site quota accounting, folders, alt text, raw streaming
  endpoint, and deletion of the stored object alongside the row.
- Keys are server-generated (`sites/<siteId>/<yyyy-mm>/<uuid>.<ext>`); the client filename is
  only ever a display value, so `../../etc/passwd.png` cannot escape the storage root.
- `scripts/media-check.mjs`: 15/15 PASS (upload, sharp dimensions, library listing, quota,
  alt text, folders, move, raw download, HTML rejection, traversal, cleanup, delete, 404).

### Bug found and fixed: stale local `.env` pointed at another project's port
- `apps/api/.env` still had `NEXT_PUBLIC_API_URL=http://localhost:4000` (another project owns
  4000/3000 on this machine), so media URLs pointed at a foreign server.
- Fixed the local env. Added `validateServerEnv()`: in production, loopback or non-HTTPS public
  URLs are a fatal startup error instead of a silent misconfiguration.
- Note: `packages/config/src/env.ts` reads `process.env` only; the API loads `.env` itself via
  `src/load-env.ts`. Any new script must import `../load-env` first.

### Phase 3a - themes (bundled catalog, install, activate)
- `ThemeCatalog` loads `themes/*/theme.json` at boot (pure JSON, no theme code is executed).
- `GET /themes`, `GET /themes/:slug` (with a full "what would this create" preview plan).
- `POST /sites/:siteId/theme/install/:slug` - creates only the pages the site is missing,
  so switching themes never destroys edited content; writes design tokens, header/footer
  trees, theme version snapshot and templates; `reset-slots` restores the header/footer.
- Bug found: the color validator rejected `oklch()` (used by every bundled theme). Widened
  the allow-list to modern CSS color functions while still rejecting `url()`, `expression`,
  `javascript:` and `color-mix()`. Verified with positive and negative cases.

### Phase 4 - renderer (JSON -> semantic HTML)
- `packages/renderer` implements renderers for all 37 registered block types plus a
  document renderer (head/SEO/JSON-LD/BASE_CSS). No React, no iframes, no user JS.
- Injection-proof primitives: text always escaped, URLs via allow-list (http/https/mailto/
  tel/relative, never `//` or `data:`), CSS values shape-checked before the style attribute.
- `scripts/renderer-check.mjs`: 60 checks PASS - registry parity (37/37), hostile content
  (`<script>`, `onerror=`, `javascript:`), unsafe links, and all 7 atlas theme pages
  rendered as complete documents with landmarks, canonical, title and no executable scripts.

---

## Session 2 — 2026-12-10 (macOS machine; baseline re-verified, dashboard + builder built)

### Environment migration: Windows -> macOS 12.7 (Intel)
- The repo moved to `/Users/shaikjilani/Downloads/nextgencms/next-gen-cms`. No MySQL, Redis,
  Docker or Homebrew existed on this machine; `apps/api/src/storage/` was **missing** from the
  repo (never committed), so the API could not compile.
- Toolchain: pnpm 10.34.5 via corepack (user shim in `~/bin`), Node v24.22.1.
- Provisioned project-local services under `~/.yourcms-dev` (outside the repo):
  - MySQL **8.0.31** (macos12-x86_64 tarball; 8.4 has no Intel macOS build) on **127.0.0.1:3308**,
    data dir `~/.yourcms-dev/mysql-data`, config `~/.yourcms-dev/my.cnf`.
  - Redis **7.2.7** built from source on **127.0.0.1:6379** (no persistence flags; dev only).
  - DB `yourcms` + user `yourcms`; dev credentials live in gitignored `apps/api/.env`.
- Migration `InitialSchema1700000000000` applied; seed run (admin/owner/editor + studio org/site).
- NOTE: the API does not actually use Redis at runtime yet (ioredis/bullmq are dependencies but
  unwired); it boots fine without Redis.

### Phase 5 — baseline verification + regression fixes (all verified)
Rebuilt the missing `storage` module from its consumers:
- `apps/api/src/storage/{storage.types,local.driver,s3.driver,storage.service,storage.module}.ts`.
  Local driver validates keys (`[A-Za-z0-9._/-]`, no `..`, no absolute), resolves inside the root.
- Public media URLs (`{API_URL}/media/<key>`) are served by a root-level Express route.
- **Public routing fixed**: `PublicSiteController` was registered under `/api/v1` (global prefix +
  default URI version) with a `*path` catch-all that would shadow every API GET route. Public
  routes are now mounted at the API root by `apps/api/src/public-site/public-routes.ts`
  (`mountPublicRoutes` in `main.ts`): `/s/:slug[/...]`, `/preview/:token[/...]`, `/robots.txt`,
  `/`, `/media/*key`, and a host-resolved fallback for custom domains. The controller class is
  reused directly (no route duplication); `PublicSiteModule` no longer registers it.
- **Publish persistence bug fixed**: `pages.service.publish()`/`publishDue()` set
  `site.published/status` in memory but never saved — public resolver kept 404ing. Now injects
  the Site repository and persists (`status="live"`).
- **Starter-content validation bug fixed**: `packages/theme-engine/src/starter-content.ts`
  emitted `members: []` / `features: []` blocks that fail the registry's `.min(1)` schemas, so
  publishing theme-generated /about, /privacy, /terms returned 400 INVALID_CONTENT. Samples added;
  the empty-gallery fallback removed (gallery items require media refs).
- **Preview links now return `url`**: `POST :pageId/preview-link` and `GET sites/:siteId/preview-link`
  include the absolute `{API_URL}/preview/<token>` URL.
- **New endpoint**: `GET /api/v1/blocks/palette` (`apps/api/src/blocks/`) exposes the canonical
  registry as JSON (metadata + prop controls + defaults) so the dashboard never bundles a second
  block system.
- **Public renderer now serves the immutable publication snapshot** (`renderPage` reads
  `page_publications.content/seo` where `isActive`, not the live draft): draft edits after a
  publish no longer leak publicly. ETag is keyed to `publicationVersion`.
- Suite results (this machine): renderer 60/60, api-check 18/18, media-check 15/15 (incl. public
  `/media` URL round-trip), theme-check 11/11, public-check 17/17, new `scripts/e2e-flow.mjs`
  30/30 (full create->theme->edit->preview->publish->public->re-edit->restore->isolation journey).

### Phase 6 — Next.js dashboard (`apps/web`, built + verified in a real browser)
- Stack: Next 15.5 (App Router) + React 19 + TypeScript + Tailwind v4 + Zustand. Workspace deps:
  `@yourcms/renderer` (canvas HTML), `@yourcms/design-tokens` (tokensToCss), `@yourcms/shared-types`.
- `lib/api.ts`: in-memory access token, HttpOnly refresh-cookie rotation, single-flight refresh,
  401 retry-once; `lib/session.tsx`: user/orgs/active-org with localStorage persistence.
- Auth screens: login, register, forgot-password, reset-password (token from query).
- Shell: collapsible sidebar, organization switcher (with role), website switcher, ⌘K command
  palette, light/dark toggle, profile dropdown (account/sign out), breadcrumbs-free focused layout.
- Screens (all wired to real APIs): Overview (real counts), Websites list + filter, **5-step create
  wizard** (info -> theme catalog w/ detail+pages preview -> brand colors/fonts/contact -> review &
  create (site + theme install + brand settings) -> auto-open builder), Pages table (publish/
  unpublish/set-home/edit/delete w/ homepage protection), Theme library (active theme card,
  catalog, install preview showing created vs kept pages, header/footer slot reset), **Media
  library** (grid/list, drag-drop + multi upload, folders, search, pagination, rename/alt/move,
  delete, storage quota bar), Site settings (general, domains add/remove w/ status, archive),
  Account (profile, password change, sessions w/ revoke, organizations).

### Phase 8 — visual page builder (P0 core; built + browser-verified)
- `lib/editor/tree.ts`: immutable tree ops (find/insert/remove/move/duplicate/re-id/path get-set),
  cycle-safe moves, index-shift correction. `lib/editor/store.ts`: Zustand document store with
  selection/hover/breakpoint/zoom/clipboard/drag/drop-target, undo+redo (100 snapshots, coalesced
  history keys), dirty/save/conflict state; editor-only state never enters page JSON.
- `components/builder/canvas.tsx`: **same-origin iframe** rendering via `renderBlocks()` +
  BASE_CSS + site tokens — byte-identical markup path to the public renderer. Overlay system
  (hover/selection outlines, breadcrumb label, drag handle, drop line/box, empty-container hints)
  injected inside the iframe; click selects innermost block, Alt+click walks up; HTML5 drag & drop
  from palette and from the layer handle with descendant-drop prevention; double-click inline text
  editing mapped per block type (commit on blur/Enter, cancel on Escape). Device widths
  (100%/768/390) + zoom scale.
- `components/builder/left-panel.tsx`: block library (search + category chips, draggable,
  double-click/Enter inserts after selection or inside selected container) + layers tree
  (collapse, select, hover-sync, move up/down).
- `components/builder/inspector.tsx`: fully schema-driven from the palette API — every field type
  (text/textarea/richtext/number/boolean/select/color/url/media/icon/date/repeater w/ item
  controls) + curated Style sections (typography/background/spacing/border-effects/layout) with
  per-breakpoint overrides (desktop/tablet/mobile tabs), hide-on toggles, animation config
  (presets/triggers/easings/duration/delay/distance/stagger/repeat/yoyo/once), lock, and page
  settings when nothing is selected.
- `components/builder/toolbar.tsx`: exit, page switcher (status badges), undo/redo, device group,
  zoom, save status badge (saved/saving/unsaved/error/conflict), Save, History, Preview (creates
  token link, opens tab), Publish (blocking save first, then **re-syncs expectedVersion** because
  the server's @VersionColumn increments on the publish save).
- `components/builder/builder.tsx`: loads page + palette + media map + tokens + layouts; debounced
  2s autosave with `expectedVersion`; 409 VERSION_CONFLICT -> modal offering "reload server
  version" or "keep mine" (explicit re-fetch + overwrite, never silent); keyboard shortcuts
  (⌘Z/⇧⌘Z/⌘Y/⌘S/⌘D/⌘C/⌘V/Delete/Escape); beforeunload guard.
- `components/builder/revisions.tsx`: history drawer (kind/label/time), revision content preview,
  restore (server re-snapshots; editor reloads).
- Browser verification (puppeteer-core + system Chrome, `docs/screenshots/*.png`): login -> sites
  -> pages -> builder (canvas renders 12 block elements, click-select, palette double-click adds
  10->11, undo 11->10, save badge "Saved") -> media -> themes -> settings -> account -> dark mode
  -> public site -> wizard. **17/17 PASS.**

### Root scripts added
- `pnpm e2e:flow` / `pnpm test:e2e` -> `scripts/e2e-flow.mjs`
- `pnpm public:check` -> `scripts/public-check.mjs`
- `pnpm web:dev` / `pnpm web:start`; `pnpm build` now includes `apps/web` (build.mjs already detected it).

### Root cause of the lost storage module (fixed)
- `.gitignore` had a bare `storage/` pattern (meant for runtime uploads) which also matched
  `apps/api/src/storage/` — the source module was **never tracked by git**, which is how it went
  missing in the Windows->macOS migration. Added `!apps/api/src/storage/` negation; runtime
  `apps/api/storage/` remains ignored. Verified with `git check-ignore`.

---

## Session 3 — 2026-12-10 (global document publication isolation; header/footer builders; global styles editor; sitemap)

### Phase 0 — baseline re-verified + checkpoint
- All services re-checked; the six session-2 suites re-run green (151 automated checks).
- Git checkpoint committed (81 files) before any session-3 changes.

### Phase 1 (P1-A) — versioned shared documents with draft/publish isolation (ADR-018)
**Backend:**
- New tables via migration `1700000001000-SiteDocuments.ts`:
  - `site_documents` (siteId, kind=header|footer|styles, draft, published, draftVersion,
    publishedVersion, publishedAt) — unique per (site, kind).
  - `site_document_revisions` (bounded 100 per site+kind; changeKind autosave|publish|restore|theme).
  - Backfill: every existing `site_themes.headerOverride/footerOverride` and `global_styles.tokens`
    row became BOTH draft and published — pre-existing live sites render exactly as before.
- `apps/api/src/documents/`: `SiteDocumentsService` (ensure/saveDraft/publish/listRevisions/
  getRevision/restoreRevision/publishedBlocks/publishedTokens/publishedVersions/applyThemeDefaults),
  `SiteDocumentsController` (`GET|PUT /sites/:siteId/documents/:kind`, `POST .../publish`,
  revisions endpoints), `DocumentsModule` (wired into app + themes + public-site modules).
  Drafts are validated before save: header/footer blocks run through the canonical
  `validatePageContent` pipeline (400 INVALID_CONTENT/INVALID_DOCUMENT); styles run through
  `designTokenSetSchema` (400 INVALID_TOKENS). Optimistic locking via `expectedVersion` (409).
- `ThemesService`: `updateSlots`/`resetSlots` now write DRAFTS only; new `publishSlots`;
  `readStyles` returns draft + published + versions + `hasUnpublishedChanges`; `updateStyles`
  merges onto the draft; new `publishStyles`; theme install/activation applies defaults to BOTH
  sides (`applyThemeDefaults`/`ensure`) so fresh installs are publicly coherent; `GET /theme`
  keeps legacy `headerOverride/footerOverride` fields but they now mirror the drafts, plus
  `headerPublished/footerPublished/hasUnpublishedChanges`.
- `PublicRenderService`: `headerFooter()` and `tokensCss()` resolve ONLY published documents
  (legacy columns kept as defensive fallback); ETag is now STABLE — sha1 of
  page.id + publicationVersion + published doc versions — so conditional requests get real 304s
  and any publish invalidates caches (draft autosaves no longer churn the ETag).
- **Sitemap fixed (KI-1)**: `sitemapTxt()` + `GET /sitemap.xml` (host-resolved) and
  `GET /s/:slug/sitemap.xml` (dev path) — published, indexable routes only; drafts, noindex pages
  and preview routes excluded; XML-escaped; site-scoped.

**Bugs found & fixed while verifying:**
- `class-transformer` + the global `ValidationPipe({transform, enableImplicitConversion})`
  CORRUPTS array-typed DTO properties: `design:type` Array metadata makes object elements become
  `[]` (`[navbar]` → `[[]]`). Matrix-tested; only `UpdateSlotsDto.header/footer` was affected.
  Fix: type them `unknown` (emits Object metadata — passes through untouched) + `@IsArray()`
  runtime check; content is fully validated in the service anyway. Documented in code.
- Test-harness artifact: node's fetch (undici) injects `cache-control: no-cache`, which per the
  `fresh` module legitimately makes responses not-fresh (200). curl/raw http see the true 304.
  `documents-check.mjs` uses raw `http.request` for the conditional test.

**Frontend (apps/web):**
- Builder generalized to scopes: `BuilderScope = {kind:"page",pageId} | {kind:"document",
  documentKind:"header"|"footer"}`. New routes `/sites/:id/builder/header` and `/builder/footer`
  (static segments win over `[pageId]`); shared `BuilderRoute` wrapper; `BuilderApp` branches
  load/save/publish/preview/revisions/conflict per scope; document preview opens the published
  site (drafts are isolated by design); toolbar hides the page switcher for documents and shows
  Published/Draft badges; inspector shows a Document info panel (versions + state) when nothing
  is selected in document scope.
- `RevisionsDrawer` generalized to any `basePath` (pages or documents) and normalizes
  `changeKind` vs `kind` for badges.
- **Global styles editor** (`/sites/:id/styles`): config-driven token editor for all seven token
  groups (colors, gradients, typography, spacing, effects, layout presets, motion) with per-token
  reset-to-theme-default, Save draft / Publish / Reset all / Import / Export JSON, draft+published
  version indicators, revision history drawer, and a live iframe preview rendering real sample
  blocks through `@yourcms/renderer` + `tokensToCss` (desktop/mobile widths).
- Shell nav + ⌘K palette gained Header / Footer / Global styles entries; themes page gained
  "Edit header/footer" links, an "Unpublished: header + footer" badge and a Publish button.

**Verification (all executed):**
- New `scripts/documents-check.mjs` (`pnpm documents:check`): **55/55** — header draft isolation,
  publish, stale-write 409, revision restore isolation + republish, footer isolation, styles
  isolation + publish, sitemap inclusion/exclusion/scoping, cross-tenant 404s, validation 400s,
  stable ETag + 304 + publish invalidation, `/theme/slots` + `/theme/styles` legacy parity.
- Browser: `verify-global-docs.mjs` **24/24** (header builder add→autosave→isolation→publish→
  revisions; styles edit→isolation→publish; nav; themes controls) with screenshots in
  `docs/screenshots/session-3/`. Session-2 `verify-ui.mjs` re-run **17/17** (no regressions).
- All six prior suites re-run green: renderer 60, api 18, media 15, themes 11, public 17,
  e2e 30 → **206 automated checks + 41 browser checks**.
- `pnpm build` (packages → API → web) green; web build lists the 3 new routes.

### Environment note
- The machine had been rebooted between sessions: MySQL/Redis/API background processes were gone.
  Restarted all three (commands documented in MORNING_REVIEW.md); data survived (no reset).

### P1-B — Trusted GSAP animation runtime (ADR-019)

**packages/animation-engine** (was a stub):
- `src/index.ts`: browser-safe helpers — `collectAnimationConfigs` (tree walk → {blockId:
  config}), `hasAnimations`, `animationElementId` (mirrors renderer sanitiser),
  `buildAnimationTags` (config JSON + defer-ordered vendor/runtime tags, `</script>`-safe
  escaping, root-relative or absolute base).
- `runtime/animation-runtime.js`: plain-JS IIFE (served verbatim, no build). Fixed trusted
  preset table for all 16 schema presets: entrances (`gsap.from`, on-load / on-scroll via
  ScrollTrigger with `scrollStart`→`top X%`, `once` + reverse toggleActions), exits
  (fade-out/zoom-out), scrub-linked parallax + scroll-progress, stagger (children),
  text-reveal (idempotent word spans, textContent only), counter (numeric count-up), and
  on-hover interactions. Per-element records → `destroy/reinit/sync/replay`; `data-yc-anim-init`
  prevents duplicates; any init failure `clearProps`es content back to visible.

**API**:
- `public-routes.ts` serves platform-owned assets same-origin with content-hashed ETags +
  caching + real 304s: `/animation-runtime.js`, `/vendor/gsap.min.js`,
  `/vendor/ScrollTrigger.min.js` (require.resolve from node_modules).
- `public-render.service.ts`: `applyAnimationRuntime()` injects config + scripts before
  `</body>` in `renderPage` (published snapshot; stable ETag covers config) and `renderPreview`
  (draft previews animate WYSIWYG). Injection only when animated blocks exist.
- `gsap@3.15.1` added to the API; license verified: Standard "no charge" license, 100% free
  including commercial use and ScrollTrigger (recorded in ADR-019).

**Dashboard**:
- `canvas.tsx`: iframe srcdoc loads the same three scripts from the API origin; every paint
  syncs `#yc-anim-config` from the store and calls `YCAnimations.sync()` (prunes replaced DOM,
  cheap re-init — no flicker while editing); `yourcms:anim-replay` event → runtime replay.
- `inspector.tsx`: Animation section gained "▶ Replay preview" + "Remove" buttons.
- `apps/web` depends on `@yourcms/animation-engine` (type-safe, tiny — no zod in the bundle).

**CRITICAL bug found & fixed while testing** (data loss): `PageContentService.normalize()`
fell back to `emptyContent` whenever validation failed — so ANY schema-invalid save (bad
animation preset, bad props, bad styles…) silently REPLACED the page with an empty document
and returned 200. Now invalid content throws 400 INVALID_CONTENT (same contract as the strict
gate); only a null/undefined payload normalises to empty. Regression checks added:
"content intact after rejected save" + "rejected save did not bump version".

**Verification (all executed):**
- New `scripts/animation-check.mjs` (`pnpm animations:check`): **36/36** — asset serving +
  304s, vendor sizes/markers, unit-level config collection + tag building, unanimated pages
  stay script-free, animated pages inject config/scripts/data-anim, config parses with
  schema-valid presets/triggers, preview parity, invalid preset → 400 + content intact +
  version unmoved, publish changes the stable ETag, conditional 304.
- Browser `verify-animations.mjs`: **25/25** — real Chrome: vendors + runtime load on the
  public page, 3 blocks initialize, on-load animation completes at opacity 1, served HTML has
  NO inline hidden states (no-JS visibility), reduced-motion emulation → runtime loads but
  initializes nothing + content visible, builder canvas: gsap/runtime loaded, config synced
  (3 entries), blocks initialized, editor overlay intact, replay event safe, zero page errors,
  zero unexpected console errors (favicon + pre-login refresh 401 excluded as benign).
  Screenshots: `docs/screenshots/session-3/15-animated-public.png`, `16-reduced-motion.png`,
  `17-builder-animations.png`.
- Full regression: renderer 60, api 18, media 15, themes 11, public 17, e2e 30, documents 55,
  animation 36 → **242 automated checks green**; browser totals now **66 checks** (17 + 24 + 25).
- `pnpm build` green (packages → API → web); web build clean.

**Remaining Phase 4 gaps** (tracked in KNOWN_ISSUES/KI-14): pinned/horizontal-scroll sections,
animation timeline UI, pause/reset controls. (The animated showcase theme landed with Aurora —
see below.)

### P1-D (partial) — Aurora: animated creative-agency showcase theme

Second bundled theme, built as the runtime's proof piece (master prompt Phase 4 acceptance):
- `themes/aurora/theme.json`: distinct editorial design system — warm-paper background, deep
  ink-violet foreground, violet/coral/amber aurora palette (oklch), light pastel hero + mesh
  gradients, serif display typography (`fontDisplay`), spacious 7rem sections, dark footer,
  glass/transparent sticky navbars, `motion.intensity: "expressive"`.
- Two layouts (standard glass + landing transparent) with navbar/footer slot recipes; 4 pages
  (`/`, `/work`, `/about`, `/contact`) with **inline `content.blocks`** (the manifest-supported
  override path in `generatePageContent`) — 28 top-level blocks, **17 animated**, covering every
  showcase requirement the media-free constraint allows: text-reveal hero heading, staggered
  service cards, counter stats, reveal clip-path quote band, scrub parallax band, per-card hover
  lift, CTA hover scale, section slide-up/fade-in reveals.
- Renderer-safety review before writing: section `yc-bg-primary` inverts text via
  `primaryForeground`; `.yc-bg-gradient`/hero mesh keep ink text → gradients authored LIGHT
  (readable); footer `dark` has built-in light text; no remote/broken placeholder images
  (product rule) — "parallax imagery" realised as a parallax gradient band.
- `scripts/agency-theme-check.mjs` (`pnpm agency:check`): **39/39** — offline: manifest schema,
  install plan, STRICT `validatePageContent` over all 49 block ids, slot blocks, required-block
  coverage, preset legality, styles.animations; API: catalog listing + metadata, install creates
  exactly 4 pages with no warnings, re-install idempotent, 17 animation entries persisted,
  publish → public HTML carries config + vendor/runtime scripts + `data-anim` markers + aurora
  copy + dark footer slot + navbar links, published tokens present.
- Browser `verify-aurora.mjs`: **14/14** — hero runtime-initialized and visible after
  text-reveal, serif display type applied, parallax band transforms on scroll, testimonials
  stagger initializes, reduced-motion initializes nothing (hero opacity 1 immediately), builder
  canvas plays 17 animated blocks with the editor overlay intact, zero page errors.
  Screenshots: `docs/screenshots/session-3/18-aurora-home.png`, `19-aurora-work.png`,
  `20-aurora-reduced.png`, `21-aurora-builder.png`.
- NOTE: ThemeCatalog scans `themes/` once at boot — the API must be restarted after adding a
  theme directory (cost us one 404 THEME_NOT_FOUND during verification; documented here so the
  next session doesn't rediscover it).

**Full regression after Aurora**: renderer 60, api 18, media 15, themes 11, public 17, e2e 30,
documents 55, animation 36, agency-theme 39 → **281 automated checks green**; browser totals now
**80 checks** (17 + 24 + 25 + 14). `pnpm build` green throughout.

### Startup automation (session 3, part 4 — closes DE-6)
- `scripts/dev-services.sh`: idempotent one-command startup — health-checks then starts MySQL
  (:3308), Redis (:6379), API (:4100, builds dist if missing, refuses without `.env`) and Web
  (:3100, builds `.next` if missing); `--build` forces `pnpm build`; `--stop` chains the stop
  script; logs to `~/.yourcms-dev/logs/`; prints URLs. Fully detached children
  (`nohup … </dev/null >>log 2>&1 &`) so it survives shell exit on a real terminal.
- `scripts/stop-services.sh`: ownership-verified shutdown — every listening PID on the four
  project ports is checked (cwd under repo/`~/.yourcms-dev`, or command references the project
  binaries) before SIGTERM→SIGKILL; foreign processes are reported and left alone; ports
  3000/4000 never examined.
- **Verified**: full cold start from all-down brought up 4/4 services (health `database: up`,
  web 200), persisted across calls, and `api-check` passed SMOKE OK against the script-started
  stack. Harness caveat documented in CONTINUATION_PROMPT.md (inside the coding-agent harness,
  launch via the background-process tool; a plain bash call reaps nohup children on return).

### Next task
P1-B2: reusable components + section library (`reusable_components` table exists), then forms
(P1-C), collections (P1-C2), and ≥4 more distinct themes (KI-4). See CONTINUATION_PROMPT.md.

---

## Session 4 — 2026-12-10 (advanced CMS: reusable components, forms, collections, quality)

### Phase 0 — baseline re-verified (starting point: HEAD e002077, tree clean)
- Machine/session reset detected at start: all services down, shell PATH minimal. Hardened
  `scripts/dev-services.sh` with a `/usr/local/bin` PATH fallback, then cold-started via the
  script: MySQL :3308, Redis :6379, API :4100 (health `database: up`), Web :3100 — 4/4 UP.
- All nine automated suites re-run green: renderer 60, api 18, media 15, themes 11, public 17,
  e2e 30, documents 55, animation 36, agency-theme 39 → **281 checks**.
- All four browser passes re-run green: verify-ui 17, verify-global-docs 24, verify-animations
  25, verify-aurora 14 → **80 checks**.
- Baseline confirmed identical to the session-3 handoff. Beginning P1-B2 (reusable components).

### P1-B2 — Reusable component system (ADR-020) — COMPLETE & VERIFIED

**Backend** (commit 0de82ba):
- Migration `1700000002000-ReusableComponents`: `reusable_components` gains category/tags/
  status/publishedBlocks/draftVersion/publishedVersion/publishedAt/updatedByUserId; new
  `reusable_component_revisions` table (bounded 100/component).
- Entities `ReusableComponent` (extended) + `ReusableComponentRevision`.
- **38th canonical block `component-ref`** (block-registry `dynamic.ts` + renderer warning-box
  fallback; palette parity check green).
- `apps/api/src/components/`: service (strict validation via validatePageContent, ref-existence,
  graph-DFS cycle rejection, optimistic locking, publish with dependency validation, archive
  lifecycle, usage scan over page drafts/active publications/header+footer docs/nested refs,
  delete guard 409 COMPONENT_IN_USE, revisions + restore, published-map, cycle-safe recursive
  hydration with deterministic per-instance ids) + controller (12 routes) + module (wired into
  app/pages/themes/public-site/documents modules).
- `PublicRenderService`: renderPage hydrates body + slots (published mode, unresolved refs
  dropped); renderPreview hydrates in draft mode (WYSIWYG); page ETag now includes max resolved
  component publishedVersion → component publishes invalidate caches (304 verified).
- `PagesService.publish` + `DocumentsService.publish` (header/footer): ref validation
  (unknown/archived → 400 COMPONENT_REF_UNKNOWN / COMPONENT_REF_ARCHIVED).
- DTO pitfall hit + fixed AGAIN during development (array-typed `unknown[]` DTO props corrupt
  under enableImplicitConversion) — fixed with `unknown` + `@IsArray()` per ADR-018, now with an
  in-code comment on the components DTOs.
- `scripts/components-check.mjs` (`pnpm components:check`): **54/54** — full acceptance workflow.

**Frontend** (commit 32e8e87):
- `lib/types.ts`: Component* types + BuilderScope component kind; `lib/editor/hydrate.ts`:
  client hydration mirror with idToRef/refToFirst maps; store: componentMap + insertRef /
  insertCopy / detachRef.
- Builder: component scope (load/save/publish/preview/conflict/revisions branches +
  published-map refresh), canvas renders hydrated blocks with ref-aware click/hover/outline/
  drop/drag-handle resolution + component-name labels, toolbar component badges + exit route,
  inspector Linked-component panel (Detach/Edit/warning) + Save-as-component modal, left panel
  Components tab (search, Linked/Copy modes, insert at selection, preview modal, edit nav).
- `component-preview-modal.tsx` (shared iframe preview: canonical renderer + tokens + media
  + device toggle); routes `/builder/component/[componentId]` + `/components` library page
  (grid/list, filters, create→builder, publish, archive, delete with usage-aware toast);
  shell nav + ⌘K entries.
- `verify-components.mjs` browser pass: **21/21** — screenshots `docs/screenshots/session-4/01..10`.
- Web typecheck + `next build` green (13 routes).

**Regression after components**: 10 suites green — renderer 60, api 18, media 15, themes 11,
public 17, e2e 30, documents 55, animation 36, agency-theme 39, components 54 → **335 automated
checks**; browser totals **101** (80 prior + 21 new).

**Docs**: ADR-020 + REUSABLE_COMPONENTS.md (module doc) + TASKS/KNOWN_ISSUES/TEST_REPORT/
ARCHITECTURE updates.

### Next task
P1-B2 remainder: professional section library (platform-catalog pre-designed sections +
builder Sections tab), then forms (P1-C1). See CONTINUATION_PROMPT.md.

### P1-B2 (remainder) — Professional section library — COMPLETE & VERIFIED

- **Catalog**: `sections/<category>/<id>.json` — **31 media-free sections across 7 categories**
  (hero 5, about 4, services 4, portfolio 3, marketing 6, contact 3, navigation 6 incl.
  header/footer variants for the slot builders). **17 carry animation configs** (text-reveal
  heroes, staggered grids, counter stats, parallax bands, hover CTAs) — ADR-019 pipeline applies
  unchanged once inserted. Neutral copy voice; no remote/tenant assets (no broken
  placeholders); gradient cards stand in for imagery.
- **API**: `apps/api/src/sections/` — SectionCatalog (boot scan with upward dir search,
  non-fatal per-file validation: metadata shape + STRICT `validatePageContent` against the live
  registry) + controller `GET /sections` (metadata list + categories) and
  `GET /sections/:sectionId` (full block tree; 404 SECTION_NOT_FOUND); JwtAuthGuard-only,
  mirroring the theme gallery. Wired into app.module.
- **Builder UI**: left panel gained a **Sections tab** (Blocks | Sections | Comps | Layers) —
  search, category filter, row click inserts an **independent copy** at the selection via the
  shared `insertionTarget()` helper + `store.insertCopy` (client re-id), per-row preview through
  the shared ComponentPreviewModal.
- **Tests**: `scripts/sections-check.mjs` (`pnpm sections:check`) **22/22** — offline validation
  of all 31 files (schema/enums/ids/no external URLs/animation coverage), API list/detail/404/401,
  end-to-end insert → publish → public render. Browser `verify-sections.mjs` **10/10** (tab
  renders, filter, preview modal iframe content, insert → canvas, toast, public output, zero
  errors); screenshots `docs/screenshots/session-4/11..13`.
- **Full regression**: 11 suites green → **357 automated checks**; browser totals **111**
  (80 prior + 21 components + 10 sections).
- **Docs**: SECTION_LIBRARY.md (module doc) + TASKS/TEST_REPORT/KNOWN_ISSUES/ARCHITECTURE updates.

### P1-C1 — Visual form builder + public submissions (ADR-021) — COMPLETE & VERIFIED

**Backend:**
- Migration `1700000003000-FormsVersioning`: `forms` gains the ADR-018/020 pattern (JSON
  `fields` draft + `publishedFields` snapshot, `draftVersion`/`publishedVersion`, `status`,
  `publishedAt`, `updatedByUserId`) + new bounded `form_revisions` table (100/form); legacy
  `form_fields` backfilled into JSON defensively and retained unused.
- `apps/api/src/forms/`: `FormsService` (strict field/settings validation — 13 field types,
  named-pattern allow-list only, safe relative redirects, server-managed honeypot; CRUD with
  optimistic locking; publish/archive/unarchive/duplicate; delete guard on submissions +
  page/document references; revisions + restore; `renderMap`/`formNames`; submissions
  list/detail/status/bulk/delete; CSV export with formula-injection guard) + admin
  `FormsController` (form:read / form:write; publish requires page:publish) + unauthenticated
  `PublicFormsController` (`POST /api/v1/public/forms/:publicKey/submit` — published-only
  resolution, per-(form,IP) rate limit 10/min → 429+Retry-After, 10 KB cap, server-side
  validation against published fields, unknown-key stripping, honeypot→spam-with-success,
  salted-sha256 IP hash, sanitized referrer/UA, consent `__consentAt`, hidden-field managed
  values, JSON + urlencoded no-JS fallback with 303/thank-you page, MailService local-adapter
  notifications).
- Renderer: `RenderContext`/`SiteRenderContext` gain `forms`/`formNames`; `formRenderer`
  rewritten — action URL, honeypot input, all 13 field types, help/error containers, width
  classes, two-column grids, preview mode (no publicKey → `data-yc-form-preview`), archived
  "no longer accepting" notice, builder-mode dashed placeholders (public output never leaks
  unresolved refs).
- `/form-runtime.js` trusted IIFE (`packages/renderer/runtime/`) served same-origin with
  content-hash ETag: fetch-based submit, inline success (safe relative redirects only),
  per-field errors, 429 notice, preview intercept, `YCFormRuntime.bind` for canvas repaints.
- `PublicRenderService`: page render passes the published-form map; ETag now includes
  referenced forms' `publishedVersion` AND disabled/key state (publish + archive invalidate);
  previews render preview-mode forms (never real submissions).

**Frontend:**
- `lib/types.ts` form types + `lib/form-templates.ts` (8 starter templates).
- Forms list page (`/sites/:id/forms`): status badges, search/filters, template-based create,
  duplicate, archive, usage-aware delete.
- Form editor (`/sites/:id/forms/:formId`): Fields tab (13-type library, drag + button
  reorder, full property panel incl. options editor), Settings tab (success/submit/redirect/
  notifications/retention/honeypot info), Submissions tab (filters, search, pagination,
  detail modal, per-row + bulk status, bulk delete, CSV export), preview modal (canonical
  renderer, draft fields, preview mode), revisions drawer, optimistic-lock save + 409 reload,
  unsaved-changes guard.
- Builder: Form-picker inspector control for the form block's `formId`; canvas loads the form
  runtime + preview-mode forms context; shell nav + ⌘K Forms entries.

**Defects found & fixed during the increment:**
1. Nest `@Post` routes return 201 — suite assertions corrected (bulk/publish/restore).
2. `exportCsv` null-form guard; editor `previewForms` union-type memo fix (tsc).
3. Test-harness: EmptyState "Create form" button collided with the modal submit (scoped to
   dialog); CSS-`uppercase` innerText traps (case-insensitive checks); textarea needs the
   TEXTAREA prototype setter ("Illegal invocation"); ref-guard page was the site homepage
   (HOMEPAGE_PROTECTED on delete → unref via PATCH instead).
4. **Product fix**: a Form block with empty `formId` rendered literally nothing on the canvas
   (probes: idCount frozen, then jumped after picker selection) — builder mode now renders an
   actionable dashed placeholder ("No form selected — choose one in the inspector"); public
   output unchanged (renders nothing, no leak).
5. Tab-label regression: renaming the Components tab to "Comps" broke verify-components'
   exact-text tab click (13/21) — restored "Components" (21/21).

**Verification:**
- `scripts/forms-check.mjs` (`pnpm forms:check`): **96/96** — validation matrices, locking,
  publish lifecycle, all submission paths (valid/5 invalid classes/stripping/honeypot/
  urlencoded 303+thank-you/rate-limit 429/cross-tenant 404), submissions management
  (hashed IP, statuses, bulk, CSV formula guard + quoting + private-column exclusion),
  lifecycle guards, revisions+restore, permissions (editor 403 publish, outsider 404),
  end-to-end render (action/honeypot/13-type markers/runtime script/hidden value/ETag
  invalidation on publish AND archive/preview mode/unpublished-ref silence), published-map.
- `verify-forms.mjs` browser pass: **24/24** — screenshots `docs/screenshots/session-4/14..19`.
- Full regression: **12 suites green → 453 automated checks**; all **7 browser suites re-run
  green → 135 checks** (17+24+25+14+21+10+24). `pnpm build` green; web typecheck clean.
- **Docs**: FORM_BUILDER.md (module doc) + ADR-021 + TASKS/KNOWN_ISSUES/TEST_REPORT/
  MORNING_REVIEW/CONTINUATION_PROMPT/ARCHITECTURE updates.

### P1-C2 — Dynamic collections (ADR-022) — COMPLETE & VERIFIED

**Backend (commit ed70c51):**
- Migration `1700000003000`→`1700000004000-CollectionEntries`: `collection_entries` gains
  `publishedData`/`publishedVersion`/`updatedByUserId` (published snapshots beside draft
  `data`), `collections` gains `schemaVersion` (schema-edit locking), new
  `collection_entry_revisions` table (bounded 100/entry); `publishedAt` is datetime(3) so
  same-second publishes keep deterministic order. **61 tables now.**
- `CollectionsService`: strict field validation (9 types, unique pattern keys, select
  options, reference targets must exist on-site, no self-reference), settings validation
  (field refs enforced on update, shape-only on create — collections are created before
  their fields exist), entry data validation + sanitization per type (unknown keys stripped),
  slug auto-generation (slugField → titleField → first text field, collision suffixes,
  soft-deleted rows still occupy slugs), slug immutable once published (SLUG_LOCKED),
  optimistic locking (entries `version`, schema `schemaVersion`), revisions + restore,
  archive/unarchive, soft delete, collection delete cascade, `renderMap` (published entries
  only, presentation resolution via settings mappers).
- Admin API `/sites/:siteId/collections…` (collection:read/write; entry publish requires
  page:publish — consistent with components/forms); `render-map` declared before `:collectionId`.
- Public dynamic routes: `/c/:collectionSlug[/:entrySlug]` (host-resolved) +
  `/s/:siteSlug/c/…` (dev), registered before the page wildcard; `hasRoutes` gate; generated
  listing/detail templates rendered through the SAME pipeline as pages (tokens, slots,
  component hydration, form runtime) with a stable ETag over entry states (publish/archive/
  delete invalidate caches; 304s verified). Sitemap includes collection listing + entry URLs.
- Renderer: `collection-list`/`collection-entry` real implementations (blocks-dynamic.ts)
  replacing empty shells — layouts/order/filter/pageSize/visibility props, deterministic
  tiebreaks; detail renders back link, h1, meta, cover, excerpt lead, body paragraphs and a
  definition list (select labels, Yes/No, url links, reference links gated on target
  hasRoutes). Builder mode (`collectionNames` in context) shows actionable placeholders;
  public output renders NOTHING for unresolved refs (no leak).
- `pages.service`: `/c/` reserved page-slug prefix (400 RESERVED_SLUG).
- `scripts/collections-check.mjs` (`pnpm collections:check`): **117/117**.

**Dashboard UI (commit f2af283):**
- Collections list page (search, counts, routes/schemaVersion badges, public-listing links,
  creation modal with auto-slug, cascade delete warning).
- Collection editor: **Entries** tab (filters/search/pagination, resolved-title table,
  status badges, edit/publish/republish/archive/unarchive/history/delete; entry modal with
  dynamic controls per field type incl. MediaPicker + reference selects, URL slug lock,
  per-field server errors, 409 reload), **Schema** tab (reorderable field cards, inline
  editors, options editor, reference targets, dirty badge, schemaVersion-locked save),
  **Settings** tab (details + presentation mappers/layout/order/page-size/columns).
- RevisionsDrawer generalized for entry-content revisions ({data, slug} preview).
- Builder: Collection picker control for `collection` props; canvas `collectionsContext`
  (render-map + names) hydrates bound collection-list blocks with real published entry cards.
- Shell: Collections sidebar entry + ⌘K action.
- `verify-collections.mjs` browser pass: **27/27**; screenshots `session-4/20..26`.

**Defects found & fixed during the increment:**
1. Create-time settings validation rejected field references before fields existed — split
   into shape-only (create) vs reference-checked (update) validation.
2. `publishedAt` second-precision made same-second publishes tie (arbitrary list order) —
   datetime(3) + deterministic slug tiebreaks in the renderer sort.
3. Detail renderer: excerpt lead never rendered when excerptField was set (inverted
   condition); `slug` data field leaked into the definition list — both fixed.
4. Page-embedded collection-list blocks missed entry-image media ids — buildMediaMap now
   takes explicit extra ids from referenced collections.
5. Reference links rendered for route-disabled targets — gated on `hasRoutes`.
6. (Test-harness) entry-modal fields are aria-labelled controls, not `<label>`-wrapped —
   verification targets them by aria-label.

**Full regression**: 13 suites green → **570 automated checks**; all **8 browser passes
green → 162 checks** (17+24+25+14+21+10+24+27). `pnpm build` + web typecheck clean.

- **Docs**: COLLECTIONS.md (module doc) + ADR-022 + TASKS/KNOWN_ISSUES/TEST_REPORT/
  MORNING_REVIEW/CONTINUATION_PROMPT/ARCHITECTURE updates.

---

## Session 5 — 2026-12-11 (professional themes, marketplace, navigation, SEO, Redis, importer, plugins)

### Phase 0 — baseline re-verified (starting point: HEAD 0a01cb8, tree clean)
- Machine had rebooted: all services down. `scripts/dev-services.sh` cold-booted MySQL/Redis/API,
  but the API health wait loop (45s) expired during Nest's slow cold start and the script exited
  before starting web — **fixed**: API wait raised to 120s with a clearer failure message;
  re-ran the idempotent script → all 4 services UP.
- All 13 API suites re-run green: **570 checks** (renderer 60, api 18, media 15, themes 11,
  public 17, e2e 30, documents 55, animation 36, agency-theme 39, components 54, sections 22,
  forms 96, collections 117).
- All 8 browser passes re-run: **162 checks**. One environment-dependent failure fixed:
  verify-ui's dark-mode check assumed a light starting appearance, but the OS now reports
  `prefers-color-scheme: dark` — the app correctly boots dark and the toggle flips to light.
  Check now asserts flip + persistence across navigation (deterministic in any environment);
  verify-ui back to 17/17.
- Baseline confirmed identical to the session-4 handoff. Beginning Phase 1 (theme library).

### Next task
P1-D: professional theme library (≥4 more distinct themes — `themes/aurora/theme.json` +
`agency-theme-check.mjs` are the templates; restart the API after adding theme dirs), SEO
audit dashboard (KI-13), navigation menus decision (KI-3), Redis wiring (KI-12), security
sweep; then HTML importer (KI-7) + plugins (KI-8). See CONTINUATION_PROMPT.md.
