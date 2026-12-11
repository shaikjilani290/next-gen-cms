# MORNING_REVIEW.md — YourCMS status for the project owner

_Date: 2026-12-10 (end of session 3). Everything below was executed and verified on this machine; nothing is aspirational._

## 1. Application startup (macOS 12.7 Intel — services do NOT survive a reboot)

### One command (verified 2026-12-10, cold start from all-down)

```bash
./scripts/dev-services.sh          # starts/checks MySQL :3308, Redis :6379, API :4100, Web :3100
./scripts/dev-services.sh --build  # same, but runs `pnpm build` first
./scripts/stop-services.sh         # ownership-verified shutdown (never touches foreign processes)
```

The start script is idempotent (health-checks every component first), writes service logs to
`~/.yourcms-dev/logs/`, and prints the URLs when done. The stop script verifies each candidate
PID belongs to this repo or `~/.yourcms-dev` (cwd or command-line check) before signalling —
ports 3000/4000 and unrelated apps are never touched.

### Required services (project-local, under `~/.yourcms-dev`)

```bash
# MySQL 8.0.31 on 127.0.0.1:3308 (skip if already up: nc -z 127.0.0.1 3308)
~/.yourcms-dev/mysql-8.0.31-macos12-x86_64/bin/mysqld --defaults-file=~/.yourcms-dev/my.cnf &

# Redis 7.2.7 on 127.0.0.1:6379 (OPTIONAL today — the API does not use it at runtime yet)
~/.yourcms-dev/redis-7.2.7/src/redis-server --port 6379 --bind 127.0.0.1 --save '' --appendonly no &
```

### One-time setup (already done on this machine)

```bash
export PATH="$HOME/bin:$PATH"          # pnpm 10.34.5 shim via corepack
pnpm install
cd apps/api && node scripts/migrations.mjs run   # InitialSchema + SiteDocuments (57 tables)
node dist/database/seed.js              # dev users + studio org/site (prints credentials)
cd ../.. && pnpm build                  # packages -> API -> web (green)
```

`apps/api/.env` (gitignored) holds dev DB credentials, generated JWT secrets, `SEED_*` logins and
`PUBLIC_SITE_URL=http://localhost:4100`. **Never commit it.**

### Run the apps

```bash
cd apps/api && node dist/main.js          # API + public sites on :4100 (Swagger: /api/docs)
cd apps/web && npx next start -p 3100     # dashboard on :3100 (rebuild: npx next build)
# Public websites: http://127.0.0.1:4100/s/<site-slug>  (served by the API — ADR-015, no 3101 app)
```

### Dev logins (seeded)

| Role | Email | Password source |
|---|---|---|
| Super admin | admin@yourcms.local | `SEED_ADMIN_PASSWORD` in `apps/api/.env` |
| Site owner | owner@yourcms.local | `SEED_OWNER_PASSWORD` in `apps/api/.env` |
| Editor | editor@yourcms.local | `SEED_EDITOR_PASSWORD` in `apps/api/.env` |

## 2. Implementation status

**COMPLETE & verified (cumulative)**

- Full backend baseline: auth/JWT+refresh rotation, RBAC, multi-tenancy, sites, pages
  (drafts/revisions/optimistic locking/immutable publications/scheduling/preview tokens),
  media library, themes (catalog/install/slots/tokens), 37-block JSON renderer, public site
  serving at the API root.
- Dashboard: auth screens, app shell, overview, websites, 5-step create wizard, pages, theme
  library, media library, site settings, account.
- Visual builder (iframe canvas through the canonical renderer): block library, layers, schema
  driven inspector, responsive overrides, animation config, undo/redo, autosave, conflict modal,
  preview, publish, revision history + restore, shortcuts, unsaved-changes guard.
- **Session 3 — global document publication isolation (ADR-018)**: versioned `site_documents`
  (draft vs published + independent version counters) and bounded `site_document_revisions` for
  header, footer and design tokens, backfilled so live sites were untouched by the migration.
  Dashboard edits are drafts; publishing is explicit; restores only touch drafts. Public ETags
  are now stable (real 304s; every publish invalidates caches). `sitemap.xml` implemented
  (published+indexable routes only).
- **Session 3 — Header & Footer builders**: the page builder generalised to document scopes
  (`/sites/:id/builder/header`, `/builder/footer`) — same canvas/inspector/undo/autosave/revisions,
  no second editing system. Themes page gained Edit/Publish slot controls.
- **Session 3 — Global styles editor** (`/sites/:id/styles`): all seven token groups (colors,
  gradients, typography, spacing, effects, layout presets, motion), per-token reset to theme
  defaults, save draft / publish / reset all / import / export JSON, live iframe preview through
  the real renderer, revision history.
- **Session 3 (part 2) — trusted GSAP animation runtime (ADR-019)**: `packages/animation-engine`
  implemented (helpers + served runtime IIFE); all 16 schema presets animate (entrances, exits,
  scrub-linked parallax/scroll-progress, stagger, text-reveal, counters, hover interactions);
  published pages + draft previews + the builder canvas all play the same trusted runtime;
  vendor GSAP/ScrollTrigger served same-origin with ETag/304; reduced-motion and no-JS visibility
  contracts browser-verified; inspector gained Replay/Remove controls. Also fixed a **critical
  silent data-loss bug**: schema-invalid page saves used to wipe content to an empty document —
  now rejected with 400 (regression-checked).
- **Session 3 (part 3) — Aurora animated agency showcase theme**: second bundled theme
  (`themes/aurora/theme.json`) with a distinct editorial design system (warm paper, ink-violet,
  violet/coral/amber aurora gradients, serif display type, dark footer) and 4 pages carrying
  **inline animated content** (17 animated blocks): text-reveal hero, staggered service cards,
  counter stats, reveal quote band, scrub parallax band, hover lifts/scales, section reveals.
  Verified: agency-theme-check 39/39 (manifest → strict content validation → install → publish →
  public HTML injection) + verify-aurora 14/14 (real Chrome incl. reduced motion + builder canvas).
  Note: the API must be restarted after adding a theme directory (catalog scans at boot).
- **Session 4 — Reusable component system (ADR-020)**: site-owned block trees with the
  draft/published versioning pattern, bounded revisions, usage tracking (pages, publications,
  header/footer docs, nested refs) and delete guards. New canonical 38th block `component-ref`
  links instances to a component's **latest published** content (follow-latest semantics;
  tokened previews show drafts WYSIWYG; unresolved refs drop safely in public and show warning
  boxes in the editor). Builder gained a component scope (`/builder/component/:id`), a
  Components tab (Linked/Copy insert modes), a Linked-component inspector panel with Detach,
  "Save as comp." for any selected block, a library page, and canvas hydration with
  per-instance unique ids feeding the page ETag. Verified: components-check 54/54 +
  verify-components 21/21. Docs: REUSABLE_COMPONENTS.md.
- **Session 4 — Professional section library**: 31 media-free pre-designed sections across 7
  categories (17 carrying animation configs), boot-scanned catalog with strict per-file
  validation, `GET /sections` (+detail), and a builder **Sections tab** with search, category
  filter, preview modal and click-to-insert as independent copies. Verified: sections-check
  22/22 + verify-sections 10/10. Docs: SECTION_LIBRARY.md.
- **Session 4 — Visual form builder (ADR-021)**: versioned forms (draft/published field
  snapshots, revisions, locking), 13 field types with named-pattern allow-list validation,
  8 starter templates, forms list + 3-tab editor (Fields/Settings/Submissions), the Form block
  wired through the renderer with a trusted `/form-runtime.js` (fetch submissions with inline
  success/errors; native urlencoded no-JS fallback with safe 303 redirect or thank-you page),
  and a hardened public submit endpoint (published-only resolution, per-(form,IP) rate limiting,
  server-side validation, unknown-key stripping, server-managed honeypot → silent spam marking,
  salted IP hashes, consent recording, formula-injection-guarded CSV export). Builder canvas
  and previews render forms in preview mode (never real submissions); form publish/archive
  invalidates page ETags. Verified: forms-check 96/96 + verify-forms 24/24 (incl. a real public
  submission with inline runtime success). Docs: FORM_BUILDER.md.
- **Session 4 — Dynamic collections (ADR-022)**: schema-managed content types with 9 field
  types (text/textarea/number/boolean/date/select/image/url/reference), entries following the
  established draft/published snapshot pattern (`publishedData` + version counters + bounded
  revisions + locking), slug auto-generation with collision suffixes and post-publish slug
  immutability, reserved **`/c/` dynamic routes** (host-resolved listing + entry detail, dev
  `/s/:site/c/…`, hasRoutes-gated, 404-safe) serving generated templates through the same
  render pipeline as pages (tokens, slots, component hydration, form runtime, stable ETag over
  entry states), `collection-list`/`collection-entry` blocks resolving **published entries
  only** (builder canvas shows actionable placeholders; public output renders nothing for
  unresolved refs), sitemap integration, and a full dashboard (list page, 3-tab editor with
  dynamic entry modal + schema cards + presentation mappers, Collection-picker inspector
  control, canvas hydration). Verified: collections-check 117/117 + verify-collections 27/27.
  Docs: COLLECTIONS.md.

**PARTIAL** — see `TASKS.md`. Highlights: 2 of ≥6 themes bundled; layouts/menus/SEO-audit/
publishing/team/billing screens missing; Redis unwired (no server-side cache, in-memory rate
limits); animation polish gaps (pinned/horizontal sections, timeline UI, pause/reset — KI-14);
form retention purge job + SMTP notifications pending; collection follow-ups (schema publish
flow, public pagination, per-entry SEO) documented in COLLECTIONS.md.

**NOT STARTED** — HTML ZIP importer, plugin engine, product landing page, Docker/deployment configs.

**BLOCKED** — none.

## 3. Demonstration walkthrough (verified working)

1. Sign in at **http://localhost:3100/login** as `owner@yourcms.local`.
2. **Websites → + New website** → wizard (info → theme → brand → create) → builder opens.
3. **Page builder**: drag/double-click blocks, edit via inspector, devices/zoom, undo/redo,
   autosave badge, History → restore, Preview (tokened, noindex), Publish. Select a block →
   **Animation** section → pick a preset (e.g. fade-in, slide-up, parallax, stagger, counter) →
   it plays live in the canvas; **▶ Replay preview** re-runs it; **Remove** clears it.
4. **Sidebar → Header**: edit the global navbar (logo/links/CTA) — same builder. Watch the
   toolbar badge flip to "Draft"; the live site is unchanged. **Publish** → the new header appears
   on every published page. History/restore works per document.
5. **Sidebar → Footer**: same flow for the global footer.
6. **Sidebar → Global styles**: change e.g. the Primary color → live preview updates instantly →
   **Save draft** (public site unchanged, "Unpublished changes" badge) → **Publish** (public site
   updates). Reset individual tokens or all to theme defaults; Import/Export JSON; History.
7. **Theme page**: shows active theme, Edit header/footer shortcuts, unpublished-slot badge +
   Publish, install previews, slot resets. Install **Aurora** on a fresh site to see the animated
   showcase: hero text-reveal, staggered cards, counting stats, parallax band, hover lifts — all
   editable in the builder like any other content.
8. **Public site**: `http://127.0.0.1:4100/s/<slug>` — semantic HTML, stable ETag (curl
     conditional requests get 304), `/sitemap.xml` lists published pages only, `/robots.txt` points
     at the sitemap. Pages with animated blocks load the platform runtime (defer, same-origin) and
     play their configured animations; with `prefers-reduced-motion` or JavaScript disabled the
     content stays fully visible.
9. **Sidebar → Components**: build a block selection (or open the library) → **Save as comp.** →
   name it. In the builder's Components tab, switch between **Linked** (instances follow the
   component's latest publish; the canvas shows a warning box until published) and **Copy**
   (independent snapshot). Select a linked instance → inspector panel shows the component name,
   resolved version, **Detach instance** and **Edit component**. The library page manages
   publish/archive/delete (delete is blocked while pages reference it).
10. **Builder → Sections tab**: 31 pre-designed sections (heroes, services, pricing, testimonials,
    FAQ, footers…) with search + category filter; hover a row for **Preview**, click to insert as
    an editable copy at the selection.
11. **Sidebar → Forms**: **+ New form** → pick a template (contact, quote request, newsletter…)
    → editor. **Fields** tab: add the 13 field types, drag to reorder, configure labels/keys/
    validation/options/patterns per field. **Settings**: success message, submit label, safe
    relative redirect, notification email (local dev adapter), retention. **Preview** renders the
    real form; **Publish** activates it. Drop the **Form** block into any page, pick the form in
    the inspector, publish the page — then submit it from the public site: the trusted runtime
    shows inline success (or per-field errors); without JavaScript the native POST still redirects
    safely. **Submissions** tab: filter/search, open a submission (IP is stored hashed), mark
    read/replied/spam/archived, bulk actions, **Export CSV** (formula-injection guarded).

12. **Sidebar → Collections**: **+ New collection** (name → auto slug, routes toggle) → editor.
    **Schema** tab: add fields from the 9-type library, reorder, configure labels/keys/options/
    references, **Save schema**. **Settings**: map title/slug/excerpt/image/body fields + list
    layout/order/size; enable public routes. **Entries** tab: create entries in the dynamic
    modal (per-type controls, media picker for images, reference selects), **Save draft** then
    **Publish** — drafts never leak; published entries get immutable slugs, revision history and
    archive/unarchive. In the builder, drop the **Collection list** block, pick the collection in
    the inspector — the canvas shows real published entry cards. Public site serves
    `/s/<site>/c/<collection>` listings + `/c/<collection>/<entry>` details on custom domains.

_Not demonstrated on purpose: HTML import, plugins._

## 4. Verification evidence (all executed 2026-12-10)

| Suite | Command | Result |
|---|---|---|
| Renderer | `node scripts/renderer-check.mjs` | 60/60 RENDERER OK |
| Pages API | `node scripts/api-check.mjs` | 18/18 SMOKE OK |
| Media API | `node scripts/media-check.mjs` | 15/15 MEDIA OK |
| Themes | `node scripts/theme-check.mjs` | 11/11 THEMES OK |
| Public site | `node scripts/public-check.mjs` | 17/17 PUBLIC OK |
| E2E journey | `node scripts/e2e-flow.mjs` | 30/30 E2E OK |
| Documents & sitemap | `node scripts/documents-check.mjs` | 55/55 DOCUMENTS OK |
| Animation runtime | `node scripts/animation-check.mjs` | 36/36 ANIMATION OK |
| Aurora agency theme | `node scripts/agency-theme-check.mjs` | 39/39 AGENCY THEME OK |
| **Reusable components (session 4)** | `node scripts/components-check.mjs` | **54/54 COMPONENTS OK** |
| **Section library (session 4)** | `node scripts/sections-check.mjs` | **22/22 SECTIONS OK** |
| **Forms (session 4)** | `node scripts/forms-check.mjs` | **96/96 FORMS OK** |
| **Collections (session 4)** | `node scripts/collections-check.mjs` | **117/117 COLLECTIONS OK** |
| Browser: dashboard+builder | `~/.yourcms-dev/e2e/verify-ui.mjs` | 17/17 UI OK |
| Browser: global docs | `~/.yourcms-dev/e2e/verify-global-docs.mjs` | 24/24 GLOBAL DOCS UI OK |
| Browser: animations | `~/.yourcms-dev/e2e/verify-animations.mjs` | 25/25 ANIMATION UI OK |
| Browser: aurora theme | `~/.yourcms-dev/e2e/verify-aurora.mjs` | 14/14 AURORA UI OK |
| **Browser: components (session 4)** | `~/.yourcms-dev/e2e/verify-components.mjs` | **21/21 COMPONENTS UI OK** |
| **Browser: sections (session 4)** | `~/.yourcms-dev/e2e/verify-sections.mjs` | **10/10 SECTIONS UI OK** |
| **Browser: forms (session 4)** | `~/.yourcms-dev/e2e/verify-forms.mjs` | **24/24 FORMS UI OK** |
| **Browser: collections (session 4)** | `~/.yourcms-dev/e2e/verify-collections.mjs` | **27/27 COLLECTIONS UI OK** |
| Builds | `pnpm build` (10 packages + API + web) | ✔ green; web lists component builder, forms, collections list/editor routes |

**Totals: 570 automated checks (13 suites) + 162 browser checks (8 passes), all green.**

Screenshots: `docs/screenshots/` (session 2, 14 files), `docs/screenshots/session-3/` (14) and
`docs/screenshots/session-4/` (26: components library/builder/save-as/insert/hydrated/linked/
detached/double/public; sections tab/preview/inserted; forms list/editor/preview/submissions;
collections list/schema/settings/entry-editor/public-listing/public-detail/builder-picker).
API docs: http://127.0.0.1:4100/api/docs while the API runs.

### Bugs found & fixed (session 3 evidence in TEST_REPORT.md §6; session 4 in §8)
1. ValidationPipe/class-transformer corrupted array-typed DTO props (`[block]` → `[[]]`) —
   `PUT /theme/slots` would have silently corrupted headers; fixed + pitfall documented (ADR-018).
   Recurred on the forms DTOs — fixed the same way with an in-code warning comment.
2. Public ETag was random per request — replaced with a stable published-state hash (now also
   covers component + form versions/state).
3. (Test-harness) undici injects `cache-control: no-cache`, masking 304s — suite now uses raw http.
4. **CRITICAL silent data loss**: schema-invalid page saves wiped content to an empty document
   (normalize() fallback) — now rejected 400 INVALID_CONTENT with regression checks.
5. Server component hydration only scanned TOP-LEVEL refs — nested refs skipped; deep scan fixed.
6. **Invisible empty Form block on canvas** — a form block with no `formId` rendered literally
   nothing in the builder; now shows an actionable dashed placeholder (public output unchanged).
7. Collections: create-time settings validation rejected field references before fields existed;
   second-precision `publishedAt` tied same-second publishes (arbitrary order); excerpt lead never
   rendered with excerptField set + slug leaked into detail dl; page-embedded blocks missed
   entry-image media ids; reference links rendered for route-disabled targets — all fixed with
   regression coverage (TEST_REPORT.md §8).

### Known limitations & risks (details in KNOWN_ISSUES.md)
- Header/footer documents have no draft preview yet (Preview opens the published site) — DE-10.
- Collections: schema is live-edited (no draft/published schema split), public listings render
  the first page only (no `?page=` pagination), no per-entry SEO — documented follow-ups in
  COLLECTIONS.md. Importer/plugins absent (KI-7, KI-8); animation polish gaps: pinned/horizontal
  sections, timeline UI, pause/reset (KI-14); 4+ more themes wanted (KI-4).
- Redis unused: no server-side render cache yet, form rate limiting in-memory (KI-12).
- Form retention purge job + SMTP notification delivery pending (policy metadata only today).
- MySQL 8.0.31 here vs 8.4 baseline elsewhere (DE-4).
- Browser E2E scripts live outside the repo until a Playwright workspace exists (DE-3).
- ThemeCatalog/SectionCatalog scan their directories at boot — restart the API after adding
  themes or sections.

### Next development prompt
Use `CONTINUATION_PROMPT.md` verbatim — reusable components, the section library, the visual
form builder AND dynamic collections are DONE and verified; session 5's priorities are the
professional theme library (≥4 more distinct themes), SEO audit dashboard, navigation menus
decision, Redis wiring and the security sweep — then the HTML importer and plugin engine.

## 5. Weighted progress estimate

Weighted by the master prompt's acceptance criteria (not files/lines):

- P0 core vertical slice: **100%** (header/footer builders + global styles + sitemap closed the gaps).
- P1-A global website design: **~90%** (header/footer/styles/isolation + **reusable components DONE**; layouts, menus outstanding).
- P1-B differentiation: **~70%** (animation runtime + Aurora showcase DONE; **reusable components + section library DONE + verified**; pinned/horizontal sections, timeline UI outstanding).
- P1-C extensibility (importer/plugins/forms/collections): **~50%** (**forms DONE + verified** incl. hardened public submissions; **collections DONE + verified** incl. /c/ dynamic routes + renderer injection + dashboard; importer/plugins pending — the two remaining sub-items).
- P1-D quality (themes/SEO/audit/perf/accessibility/security): **~32%** (sitemap + ETag caching + data-loss fix + **section library** done; 2 of ≥6 themes bundled; audit UI, Redis cache, sweeps pending).
- P2 SaaS: **~5%** (unchanged).

**Overall: roughly 68% of the full master-prompt scope, with the entire
creation→publication workflow — global documents, reusable components, sections, animations,
forms with public submissions and dynamic collections — demonstrably working, isolated and
verified end-to-end.**