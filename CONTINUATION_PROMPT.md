# CONTINUATION PROMPT — YourCMS (paste this at the start of the next session)

> Status as of 2026-12-10 (end of session 4: reusable components, section library, visual form
> builder AND dynamic collections are COMPLETE and verified). Do NOT re-do anything listed as
> COMPLETE.

## Read first (in this order)
1. `PROGRESS.md` — especially the "Session 4" sections (components ADR-020, section library,
   forms ADR-021, collections ADR-022, the ValidationPipe DTO pitfall (hit twice), and the
   collections defect list).
2. `TASKS.md` — authoritative per-feature statuses.
3. `DECISIONS.md` — ADR-015 (public routes at API root; no 3101 app), ADR-016 (iframe canvas via
   the canonical renderer; native HTML5 DnD), ADR-017 (dashboard stack; palette via API; version
   re-sync after publish), ADR-018 (versioned shared documents + DTO array pitfall), ADR-019
   (trusted GSAP animation runtime), **ADR-020 (reusable components: follow-latest-published
   linking, safe fallbacks, hydration id maps)**, **ADR-021 (forms: published-snapshot
   versioning, hardened public submit endpoint)**, **ADR-022 (dynamic collections: entry snapshot
   versioning, reserved /c/ routes, generated templates, builder-mode placeholders)**.
4. `KNOWN_ISSUES.md` (open gaps KI-3, KI-4, KI-7..KI-14, debt DE-1..DE-11), `TEST_REPORT.md`,
   and the module docs: `REUSABLE_COMPONENTS.md`, `SECTION_LIBRARY.md`, `FORM_BUILDER.md`,
   `COLLECTIONS.md`.

## Environment (macOS 12.7 Intel — services DO NOT survive a machine reboot)
- Repo: `/Users/shaikjilani/Downloads/nextgencms/next-gen-cms`. pnpm 10.34.5 via corepack shim:
  `export PATH="$HOME/bin:$PATH"` in every new shell (add `/usr/local/bin` if node is missing).
- Start everything with the verified startup scripts (idempotent; health-checks each component;
  logs to `~/.yourcms-dev/logs/`):
  ```bash
  ./scripts/dev-services.sh           # MySQL :3308 + Redis :6379 + API :4100 + Web :3100
  ./scripts/dev-services.sh --build   # force `pnpm build` first
  ./scripts/stop-services.sh          # ownership-verified stop (never touches foreign PIDs)
  ```
  NOTE: inside this coding-agent harness, launch `dev-services.sh` via the background-process tool
  (a plain bash call reaps its nohup children when the call returns); on a real terminal the
  scripts work as-is.
- `apps/api/.env` (gitignored): dev DB creds, JWT secrets, `SEED_*` (admin/owner/editor@yourcms.local),
  `PUBLIC_SITE_URL=http://localhost:4100` (the API serves public sites — ADR-015).
- Migrations: `cd apps/api && node scripts/migrations.mjs run`. Seed: `node dist/database/seed.js`.
- Builds: `pnpm build` (packages → API → web). Web typecheck: `cd apps/web && npx tsc --noEmit`.
- Verification: `node scripts/{renderer,api,media,theme,public,e2e,documents,animation,agency-theme,
  components,sections,forms,collections}-check.mjs` (**570 checks, 13 suites**) + browser passes
  `node ~/.yourcms-dev/e2e/{verify-ui,verify-global-docs,verify-animations,verify-aurora,
  verify-components,verify-sections,verify-forms,verify-collections}.mjs` (**162 checks, 8
  passes**; screenshots in `docs/screenshots/` + `session-3/` + `session-4/`).

## Already COMPLETE and VERIFIED (do not rebuild)
- Backend baseline (sessions 1–2): auth/JWT+refresh, RBAC (collection:read/write exist; viewer
  lacks them), multi-tenancy, orgs, sites+domains+settings, pages (CRUD/drafts/revisions/
  optimistic locking/immutable publications/scheduled publish/preview tokens/slug redirects),
  media library, themes (catalog/install-preview/activation/slots/tokens), renderer (semantic
  HTML, injection-proof), public serving at API root (`/s/:slug`, `/preview/:token`,
  `/robots.txt`, `/media/*`, host fallback), `GET /api/v1/blocks/palette`.
- **Session 3 (ADR-018)**: versioned shared documents (`site_documents` + revisions); draft/
  publish isolation for header/footer/styles; stable sha1 ETag (304s; publish invalidates);
  `sitemap.xml`.
- **Session 3 (ADR-019)**: trusted GSAP animation runtime — all 16 presets animate on published
  pages, previews and the builder canvas; vendor scripts + runtime served same-origin with ETags;
  reduced-motion + no-JS visibility contracts browser-verified.
- **Dashboard (`apps/web`)**: auth screens, shell (sidebar/org+site switchers/⌘K/dark mode),
  overview, sites, 5-step create wizard, pages, theme library, media library, site settings,
  account. Header/footer builder scopes. Global styles editor.
- **Visual builder**: page + document + **component scopes** via `BuilderScope`; iframe canvas
  through the real renderer; palette/layers/inspector (schema-driven, responsive overrides,
  animation config, lock, **Form picker**, **Collection picker**); undo/redo; 2s autosave; 409
  conflict modal; preview; publish (version re-sync); revision history + restore (drawer
  generalized: pages/documents/components/forms/entries); shortcuts; beforeunload guard.
- **Session 4 — Reusable components (ADR-020)**: versioned components + revisions; canonical
  38th block `component-ref` with follow-latest-published hydration (server + client id maps);
  page ETag covers component versions; library page, Components tab (Linked/Copy), component
  builder scope, inspector Detach/Edit panel, "Save as comp." Verified: components-check 54/54 +
  verify-components 21/21.
- **Session 4 — Section library**: 31 media-free sections (7 categories, 17 animated) in
  `sections/`; boot-scanned catalog with strict validation; `GET /sections`; builder Sections tab
  (search/filter/preview/insert-as-copy). Verified: sections-check 22/22 + verify-sections 10/10.
- **Session 4 — Visual form builder (ADR-021)**: versioned forms (draft `fields` +
  `publishedFields` + revisions + locking); 13 field types, named-pattern allow-list; 8 templates;
  forms list + 3-tab editor; Form block through the renderer + trusted `/form-runtime.js`
  (fetch submit, inline success/errors, preview-mode intercept, urlencoded no-JS fallback with
  safe 303/thank-you); hardened public submit endpoint (published-only resolution, per-(form,IP)
  rate limit, server-side validation, unknown-key stripping, server-managed honeypot → silent
  spam, salted IP hashes, consent recording, formula-injection-guarded CSV). Verified:
  forms-check 96/96 + verify-forms 24/24.
- **Session 4 — Dynamic collections (ADR-022)**: 9 field types; entries with draft `data` +
  `publishedData` snapshots, version counters, bounded revisions, locking, slug auto-generation
  + post-publish immutability; admin API under `/sites/:id/collections` (entry publish requires
  page:publish); reserved `/c/` dynamic routes (host + `/s/:slug/c/` dev paths, hasRoutes gate,
  generated listing/detail templates through the page pipeline, ETag over entry states);
  `collection-list`/`collection-entry` renderer blocks (published entries only; builder-mode
  placeholders; public silence for unresolved refs); sitemap integration; `/c/` reserved page-slug
  guard; dashboard list page + 3-tab editor (Entries/Schema/Settings) + dynamic entry modal +
  Collection picker + canvas hydration. Verified: collections-check 117/117 +
  verify-collections 27/27. Docs: COLLECTIONS.md.

## NEXT TASKS — priority order

### P1-D. Professional theme library (KI-4) — TOP PRIORITY
- ≥4 more distinct themes (corporate, restaurant, education, portfolio, blog…). `atlas` (SaaS)
  and `aurora` (animated agency) are done; **use `themes/aurora/theme.json` +
  `scripts/agency-theme-check.mjs` as the per-theme template** (offline strict validation of
  every block id + install/publish/injection API tests + browser pass with screenshots).
- REMEMBER: ThemeCatalog AND SectionCatalog scan their directories at boot — restart the API
  after adding a theme dir.
- Each theme: distinct tokens/layouts/page structures (not recolors); inline `content.blocks`
  override supported (aurora pattern); requiredBlocks registry-checked.

### P1-D continued. SEO audit + menus + performance + security
- SEO audit dashboard (KI-13): endpoint + UI reporting real issues (missing/duplicate titles,
  alt text, heading hierarchy, broken internal links, oversized images); no fabricated scores.
  Sitemap already covers pages + collections.
- Navigation menus (KI-3): decide menus API vs navbar `links` prop; implement + UI if chosen.
- Performance (KI-12): wire Redis for public render caching keyed by the stable ETag; move form
  rate limiting + throttling to Redis; profile editor with a 200+ block page.
- Security sweep (master prompt Phase 27) + `pnpm audit`; extend negative tests across suites.
- Collection follow-ups (enhancements, COLLECTIONS.md limitations): schema draft/publish flow,
  public listing pagination (`?page=`), per-entry SEO overrides, retention policy.

### Remaining P1 extensibility
- HTML ZIP importer (KI-7): `packages/html-importer` stub + `import_jobs` table — secure pipeline
  (zip-slip/bomb/traversal guards), PostCSS subset conversion, asset import, manifest generation.
- Plugin engine (KI-8): `packages/plugin-sdk` stub — controlled SDK, bundled plugins,
  site-level activation, marketplace UI.

### P2 (only after P1): billing/quotas enforcement + UI, super admin UI, domain verification
flow, product landing page.

## Working rules (unchanged + session-4 lessons)
- Preserve the frozen architecture: JSON content, one canonical block registry (server-side;
  palette via API), renderer emits semantic HTML without React, multi-tenancy mandatory, no user
  JS (platform-owned trusted runtimes only), iframe canvas stays (ADR-016).
- Never reset the DB, never commit `.env`/secrets, never fabricate results; update
  PROGRESS/TASKS/DECISIONS/KNOWN_ISSUES/TEST_REPORT (+ module docs) after every increment; keep
  all **thirteen check suites + eight browser passes** green; leave the app runnable; commit
  checkpoints in git.
- After API changes: `cd apps/api && npx tsc -p tsconfig.build.json`, restart `node dist/main.js`,
  re-run relevant suites. After renderer/package changes: rebuild the package AND `pnpm build`
  (web bundles package dists; the API also caches package dists in memory — restart it). After
  web changes: `npx tsc --noEmit && npx next build`, restart `next start -p 3100`.
- **DTO pitfall (ADR-018, hit twice now)**: never type a DTO property as `SomeType[]` under the
  global ValidationPipe — use `unknown` + `@IsArray()` and validate content in the service.
- **Nest POST routes return 201** — test assertions should accept 200||201 for POST.
- **Entry/modal test hooks**: dynamic entry-editor controls are aria-labelled (not label-wrapped)
  — target by `aria-label`; CSS `uppercase` transforms innerText (compare case-insensitively);
  `offsetParent` is null for fixed-position modals (match by content); textareas need the
  HTMLTextAreaElement prototype setter; EmptyState buttons can collide with modal buttons (scope
  clicks to `[role="dialog"]`); tab labels must match test selectors exactly.
- Builder canvas contexts are PROPS from BuilderApp (formsContext strips public keys;
  collectionsContext passes the render-map + names as the builder-mode signal) — never pass real
  capability keys to the canvas.
- Version re-sync after publish: `@VersionColumn` increments on EVERY save (publish included) —
  toolbar/builder re-fetch the version after publishing (DE-2 pattern, applies to forms entries
  and collection entries too).
