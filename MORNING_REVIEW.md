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

**PARTIAL** — see `TASKS.md`. Highlights: 2 of ≥6 themes bundled; layouts/menus/reusable
components/SEO-audit/publishing/team/billing screens missing; collections & forms have DB tables
but no API/UI; Redis unwired (no server-side cache, in-memory rate limits); animation polish gaps
(pinned/horizontal sections, timeline UI, pause/reset — KI-14).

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

_Not demonstrated on purpose: forms/collections (no API yet), HTML import, plugins._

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
| **Aurora agency theme (new)** | `node scripts/agency-theme-check.mjs` | **39/39 AGENCY THEME OK** |
| Browser: dashboard+builder | `~/.yourcms-dev/e2e/verify-ui.mjs` | 17/17 UI OK |
| Browser: global docs | `~/.yourcms-dev/e2e/verify-global-docs.mjs` | 24/24 GLOBAL DOCS UI OK |
| Browser: animations | `~/.yourcms-dev/e2e/verify-animations.mjs` | 25/25 ANIMATION UI OK |
| **Browser: aurora theme (new)** | `~/.yourcms-dev/e2e/verify-aurora.mjs` | **14/14 AURORA UI OK** |
| Builds | `pnpm build` (10 packages + API + web) | ✔ green; web lists builder/header, builder/footer, styles routes |

**Totals: 281 automated checks + 80 browser checks, all green.**

Screenshots: `docs/screenshots/` (session 2, 14 files) and `docs/screenshots/session-3/` (14:
header builder, draft saved, published, revisions, styles editor, styles published, themes,
animated public page, reduced-motion, builder animations, **aurora home, aurora work parallax,
aurora reduced-motion, aurora builder**).
API docs: http://127.0.0.1:4100/api/docs while the API runs.

### Bugs found & fixed this session (evidence in TEST_REPORT.md §6)
1. ValidationPipe/class-transformer corrupted array-typed DTO props (`[block]` → `[[]]`) —
   `PUT /theme/slots` would have silently corrupted headers; fixed + pitfall documented (ADR-018).
2. Public ETag was random per request — replaced with a stable published-state hash.
3. (Test-harness) undici injects `cache-control: no-cache`, masking 304s — suite now uses raw http.
4. **CRITICAL silent data loss**: schema-invalid page saves wiped content to an empty document
   (normalize() fallback) — now rejected 400 INVALID_CONTENT with regression checks.

### Known limitations & risks (details in KNOWN_ISSUES.md)
- Header/footer documents have no draft preview yet (Preview opens the published site) — DE-10.
- Collections/forms/importer/plugins absent (KI-5, KI-7, KI-8); animation polish gaps:
  pinned/horizontal sections, timeline UI, pause/reset (KI-14); 4+ more themes wanted (KI-4).
- Redis unused: no server-side render cache yet, in-memory rate limiting (KI-12).
- MySQL 8.0.31 here vs 8.4 baseline elsewhere (DE-4).
- Browser E2E scripts live outside the repo until a Playwright workspace exists (DE-3).
- ThemeCatalog scans `themes/` at boot — restart the API after adding a theme directory.

### Next development prompt
Use `CONTINUATION_PROMPT.md` verbatim — the GSAP animation runtime AND the animated showcase
theme (Aurora) are DONE; session 4 priority is reusable components + section library (P1-B2),
then forms, collections, more themes, SEO audit.

## 5. Weighted progress estimate

Weighted by the master prompt's acceptance criteria (not files/lines):

- P0 core vertical slice: **100%** (was ~95% — header/footer builders + global styles + sitemap closed the gaps).
- P1-A global website design: **~85%** (header/footer/styles/isolation done; layouts, menus, reusable components outstanding).
- P1-B differentiation: **~55%** (animation runtime DONE + verified incl. reduced-motion/no-JS contracts, builder live playback, replay controls; **animated showcase theme (Aurora) DONE + verified**; pinned/horizontal sections, timeline UI outstanding; reusable components not started).
- P1-C extensibility (importer/plugins/forms/collections): **~5%** (DB tables only).
- P1-D quality (themes/SEO/audit/perf/accessibility/security): **~28%** (sitemap + ETag caching + data-loss fix done; **2 of ≥6 themes bundled incl. the showcase**; audit UI, Redis cache, sweeps pending).
- P2 SaaS: **~5%** (unchanged).

**Overall: roughly 55% of the full master-prompt scope, with the entire creation→publication
workflow — including global documents and animated showcases — demonstrably working, isolated
and verified end-to-end.**