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

### Next task
P1-B: GSAP animation runtime (`packages/animation-engine` is still a stub; the builder already
configures `animation` JSON and the renderer emits `data-anim*` attributes — the trusted runtime
script + vendor bundle + reduced-motion handling + builder preview are missing). Then forms
(P1-C). See CONTINUATION_PROMPT.md.
