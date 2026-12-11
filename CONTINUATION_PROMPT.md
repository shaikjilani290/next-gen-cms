# CONTINUATION PROMPT — YourCMS (paste this at the start of the next session)

> Status as of 2026-12-10 (end of session 4: reusable components, section library, and the
> visual form builder are COMPLETE and verified). Do NOT re-do anything listed as COMPLETE.

## Read first (in this order)
1. `PROGRESS.md` — especially the "Session 4" sections (components ADR-020, section library,
   forms ADR-021, the ValidationPipe DTO pitfall recurrence, and the invisible-empty-form-block
   placeholder fix).
2. `TASKS.md` — authoritative per-feature statuses.
3. `DECISIONS.md` — ADR-015 (public routes at API root; no 3101 app), ADR-016 (iframe canvas via
   the canonical renderer; native HTML5 DnD), ADR-017 (dashboard stack; palette via API; version
   re-sync after publish), ADR-018 (versioned shared documents + DTO array pitfall), ADR-019
   (trusted GSAP animation runtime), **ADR-020 (reusable components: follow-latest-published
   linking, safe fallbacks, hydration id maps)**, **ADR-021 (forms: published-snapshot
   versioning, hardened public submit endpoint)**.
4. `KNOWN_ISSUES.md` (open gaps KI-3..KI-5(collections), KI-7..KI-14, debt DE-1..DE-10),
   `TEST_REPORT.md`, and the module docs: `REUSABLE_COMPONENTS.md`, `SECTION_LIBRARY.md`,
   `FORM_BUILDER.md`.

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
  NOTE: inside this coding-agent harness, launch `dev-services.sh` via the background-process tool
  (a plain bash call reaps its nohup children when the call returns); on a real terminal the
  scripts work as-is.
- `apps/api/.env` (gitignored): dev DB creds, JWT secrets, `SEED_*` (admin/owner/editor@yourcms.local),
  `PUBLIC_SITE_URL=http://localhost:4100` (the API serves public sites — ADR-015).
- Migrations: `cd apps/api && node scripts/migrations.mjs run`. Seed: `node dist/database/seed.js`.
- Builds: `pnpm build` (packages → API → web). Web typecheck: `cd apps/web && npx tsc --noEmit`.
- Verification: `node scripts/{renderer,api,media,theme,public,e2e,documents,animation,agency-theme,
  components,sections,forms}-check.mjs` (**453 checks, 12 suites**) + browser passes
  `node ~/.yourcms-dev/e2e/{verify-ui,verify-global-docs,verify-animations,verify-aurora,
  verify-components,verify-sections,verify-forms}.mjs` (**135 checks, 7 passes**; screenshots land
  in `docs/screenshots/` + `docs/screenshots/session-3/` + `docs/screenshots/session-4/`).

## Already COMPLETE and VERIFIED (do not rebuild)
- Backend baseline (sessions 1–2): auth/JWT+refresh, RBAC, multi-tenancy, orgs, sites+domains+
  settings, pages (CRUD/drafts/revisions/optimistic locking/immutable publications/scheduled
  publish/preview tokens/slug redirects), media library, themes (catalog/install-preview/
  activation/slots/tokens), renderer (semantic HTML, injection-proof), public serving at API root
  (`/s/:slug`, `/preview/:token`, `/robots.txt`, `/media/*`, host fallback),
  `GET /api/v1/blocks/palette`.
- **Session 3 (ADR-018)**: versioned shared documents (`site_documents` + revisions); draft/publish
  isolation for header/footer/styles; stable sha1 ETag (304s; publish invalidates); `sitemap.xml`.
- **Session 3 (ADR-019)**: trusted GSAP animation runtime — all 16 presets animate on published
  pages, previews and the builder canvas; vendor scripts + runtime served same-origin with ETags;
  reduced-motion + no-JS visibility contracts browser-verified.
- **Dashboard (`apps/web`)**: auth screens, shell (sidebar/org+site switchers/⌘K/dark mode),
  overview, sites, 5-step create wizard, pages, theme library, media library, site settings,
  account. Header/footer builder scopes. Global styles editor.
- **Visual builder**: page + document + **component scopes** via `BuilderScope`; iframe canvas
  through the real renderer; palette/layers/inspector (schema-driven, responsive overrides,
  animation config, lock, **Form picker**); undo/redo; 2s autosave; 409 conflict modal; preview;
  publish (version re-sync); revision history + restore; shortcuts; beforeunload guard.
- **Session 4 — Reusable components (ADR-020)**: `reusable_components` + `reusable_component_revisions`;
  components module (strict validation, locking, publish, archive, duplicate, delete guard with
  usage scan, revisions + restore, `published-map`, `formNames`-style placeholder labels);
  canonical 38th block `component-ref` with follow-latest-published hydration (server
  `ComponentsService.hydrate` + client `lib/editor/hydrate.ts` with idToRef/refToFirst maps);
  page ETag includes resolved component versions; builder component scope + Components tab
  (Linked/Copy insert modes) + library page + inspector Linked-component panel (Detach/Edit) +
  "Save as comp." action. Verified: components-check 54/54 + verify-components 21/21.
- **Session 4 — Section library**: `sections/` catalog (31 media-free sections, 7 categories, 17
  animated); `SectionCatalog` boot scan with strict per-file validation; `GET /sections` +
  `GET /sections/:id`; builder **Sections tab** (search, category filter, preview modal,
  click-to-insert independent copies). Verified: sections-check 22/22 + verify-sections 10/10.
- **Session 4 — Visual form builder (ADR-021)**: `forms` versioned (draft `fields` JSON +
  `publishedFields` snapshot + counters + status) + `form_revisions`; `form_fields` legacy table
  superseded (retained, backfilled); forms module (13 field types, named-pattern allow-list only,
  safe relative redirects, server-managed honeypot, locking, publish requires `page:publish`,
  duplicate, archive/unarchive, delete guards on submissions + page/document references,
  submissions list/detail/status/bulk/delete, CSV with formula-injection guard); public submit
  endpoint `POST /api/v1/public/forms/:publicKey/submit` (published-only resolution, per-(form,IP)
  10/min rate limit → 429+Retry-After, 10 KB cap, server-side validation vs published fields,
  unknown-key stripping, honeypot→silent spam, salted sha256 IP hash, consent `__consentAt`,
  hidden managed values, JSON + urlencoded no-JS fallback with 303/thank-you page, local-adapter
  notifications); renderer `formRenderer` full rewrite (action URL, honeypot input, all 13 types,
  help/error containers, widths, two-column, preview mode, archived notice, builder placeholders
  via `formNames` presence); trusted `/form-runtime.js` (fetch submit, inline success/errors,
  preview intercept, `YCFormRuntime.bind`); `PublicRenderService` passes published-form map +
  ETag covers form version/disabled/key state; previews render preview-mode forms (never submit);
  dashboard: forms list page (8 templates) + 3-tab editor (Fields drag-reorder + property panel /
  Settings / Submissions with detail modal, bulk actions, CSV export) + preview + revisions.
  Verified: forms-check 96/96 + verify-forms 24/24 (real public submission with inline success).

## NEXT TASKS — priority order

### P1-C2. Dynamic collections (KI-5) — NOW THE TOP PRIORITY
- Tables exist: `collections`, `collection_fields`, `collection_entries` (entry revisions? —
  check schema; add a migration only if needed). `collection-list` / `collection-entry` blocks
  exist in the registry and currently render empty shells publicly.
- API: collection schema CRUD (fields: type/label/required/options/slug-source/display-field),
  entries CRUD with draft/published snapshots (reuse the ADR-018/020/021 versioning pattern),
  revisions, locking; public dynamic routes: collection listing pages + entry detail pages by
  slug (tenant-scoped resolution in `SiteResolverService`/public routes — decide the URL scheme,
  e.g. `/s/:slug/:collectionSlug/:entrySlug?` or dedicated reserved prefixes; MUST NOT collide
  with page slugs, `/preview/`, `/media/`, `/api/`); renderer data injection: resolve
  `collection-list`/`collection-entry` blocks against PUBLISHED entries only (like components/
  forms); SEO metadata from published entries.
- Builder: collection binding selector in the inspector (controlled field references — dropdown
  of collection fields, NO free expressions); canvas renders real entry data in preview mode.
- Dashboard: collections list + schema editor + entries manager pages.
- Tests: `scripts/collections-check.mjs` (follow forms-check structure) + `verify-collections.mjs`
  browser pass. Docs: COLLECTIONS.md + ADR-022.

### P1-B3. Animation polish (KI-14)
- Pinned sections / horizontal-scroll sections (runtime: ScrollTrigger `pin` + scrub — keep
  content visible without JS and honor reduced motion).
- Inspector: pause/reset controls; simple sequence timeline where practical.

### P1-D. Themes, SEO, quality
- ≥4 more distinct themes (corporate, restaurant, education, portfolio, blog…) — `atlas` (SaaS)
  and `aurora` (animated agency) are done; `themes/aurora/theme.json` + `agency-theme-check.mjs`
  are the templates. REMEMBER: restart the API after adding a theme directory (ThemeCatalog and
  SectionCatalog scan at boot only).
- SEO audit dashboard (KI-13): endpoint + UI reporting real issues (missing/duplicate titles,
  alt text, heading hierarchy, broken internal links, oversized images); no fabricated scores.
- Navigation menus (KI-3): decide menus API vs navbar `links` prop; implement + UI if chosen.
- Performance (KI-12): wire Redis for public render caching keyed by the stable ETag; move form
  rate limiting + throttling to Redis; form retention purge job; profile editor with a 200+ block
  page.
- Security sweep (Phase 27 list) + `pnpm audit`; extend negative tests across suites.
- Playwright migration of the seven puppeteer scripts into `tests/e2e` when that workspace exists.

### P2 (only after P1): billing/quotas enforcement + UI, super admin UI, domain verification
flow, HTML ZIP importer (KI-7), plugin engine (KI-8), product landing page.

## Working rules (unchanged)
- Preserve the frozen architecture: JSON content, one canonical block registry (server-side;
  palette via API), renderer emits semantic HTML without React, multi-tenancy mandatory, no user
  JS (platform-owned trusted runtimes only), iframe canvas stays (ADR-016).
- Never reset the DB, never commit `.env`/secrets, never fabricate results; update
  PROGRESS/TASKS/DECISIONS/KNOWN_ISSUES/TEST_REPORT (+ module docs) after every increment; keep
  all **twelve check suites + seven browser passes** green; leave the app runnable; commit
  checkpoints in git.
- After API changes: `cd apps/api && npx tsc -p tsconfig.build.json`, restart `node dist/main.js`,
  re-run relevant suites. After renderer/package changes: rebuild the package AND `pnpm build`
  (web bundles package dists), restart `next start -p 3100`. After web changes:
  `npx tsc --noEmit && npx next build`, restart.
- DTO reminder (ADR-018, hit twice now): never type a DTO property as `SomeType[]` under the
  global ValidationPipe — use `unknown` + `@IsArray()` and validate content in the service.
- POST routes return 201 by default in Nest — test assertions should accept 200||201.
- Browser-test gotchas learned the hard way: CSS `uppercase` transforms innerText (compare
  case-insensitively); `offsetParent` is null for fixed-position modals (match by content);
  textareas need the HTMLTextAreaElement prototype setter; EmptyState buttons can collide with
  modal buttons (scope clicks to `[role="dialog"]`); tab labels must match test selectors exactly
  (renaming "Components" → "Comps" broke verify-components).
- Builder canvas forms are PREVIEW mode by design (publicKeys stripped in `refreshFormsContext`) —
  never "fix" this by passing real keys to the canvas.