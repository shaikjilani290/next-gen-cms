# MORNING_REVIEW.md — YourCMS status for the project owner

_Date: 2026-12-10 (end of session 2). Everything below was executed and verified on this machine; nothing is aspirational._

## 1. Application startup (macOS 12.7 Intel — the old Windows notes are obsolete)

### Required services (project-local, outside the repo, under `~/.yourcms-dev`)

```bash
# MySQL 8.0.31 on 127.0.0.1:3308 (skip if already running: nc -z 127.0.0.1 3308)
~/.yourcms-dev/mysql-8.0.31-macos12-x86_64/bin/mysqld --defaults-file=~/.yourcms-dev/my.cnf &

# Redis 7.2.7 on 127.0.0.1:6379 (OPTIONAL today — the API does not use it at runtime yet)
~/.yourcms-dev/redis-7.2.7/src/redis-server --port 6379 --bind 127.0.0.1 --save '' --appendonly no &
```

### One-time setup (already done on this machine)

```bash
export PATH="$HOME/bin:$PATH"          # pnpm 10.34.5 shim installed via corepack
pnpm install                            # workspace dependencies
cd apps/api && node scripts/migrations.mjs run   # applies InitialSchema (55 tables)
node dist/database/seed.js              # dev users + studio org/site (prints credentials)
cd ../.. && pnpm build                  # packages -> API -> web (all verified green)
```

`apps/api/.env` (gitignored) holds the dev DB password, generated JWT secrets and the `SEED_*`
credentials. **Never commit it.**

### Run the apps

```bash
# API on http://127.0.0.1:4100  (Swagger UI: http://127.0.0.1:4100/api/docs)
cd apps/api && node dist/main.js

# Dashboard on http://localhost:3100  (rebuild with `npx next build` after web changes)
cd apps/web && npx next start -p 3100        # or: pnpm web:dev  (dev server)

# Public websites: http://127.0.0.1:4100/s/<site-slug>   (served by the API — no separate 3101 app; see ADR-015)
```

### Dev logins (seeded)

| Role | Email | Password source |
|---|---|---|
| Super admin | admin@yourcms.local | `SEED_ADMIN_PASSWORD` in `apps/api/.env` |
| Site owner | owner@yourcms.local | `SEED_OWNER_PASSWORD` in `apps/api/.env` |
| Editor | editor@yourcms.local | `SEED_EDITOR_PASSWORD` in `apps/api/.env` |

## 2. Implementation status

**COMPLETE & verified this session**

- Environment re-provisioned on macOS (MySQL 8.0.31 :3308, Redis 7.2.7 :6379, pnpm via corepack).
- **Baseline regressions fixed** (the repo had lost `apps/api/src/storage/` in the migration and the public routes were unreachable):
  storage module rebuilt (local + S3 drivers, traversal-safe), public routes mounted at the API
  root (`/s/:slug`, `/preview/:token`, `/robots.txt`, `/media/*`, host fallback), publish now
  persists `site.published/status`, theme starter content passes schema validation, preview links
  return absolute URLs, new `GET /api/v1/blocks/palette`, and **the public renderer now serves the
  immutable publication snapshot** (draft edits no longer leak to published sites).
- **Full Next.js dashboard (`apps/web`)**: login/register/forgot/reset, app shell (collapsible
  sidebar, org switcher, site switcher, ⌘K command palette, dark mode, profile menu), overview,
  websites list, 5-step website creation wizard, pages management, theme library with install
  preview, media library (grid/list, upload, folders, quota, editing), site settings (general,
  domains, archive), account (profile, password, sessions, organizations).
- **Professional visual page builder**: iframe canvas rendered by the *same* `@yourcms/renderer`
  used publicly; block library (37 blocks, search + categories); drag & drop add/move/reorder with
  drop indicators and cycle protection; layers tree; schema-driven property inspector (every prop
  control type incl. repeaters + media picker); per-block style editor with desktop/tablet/mobile
  overrides and hide-on toggles; animation configuration UI; undo/redo; 2s autosave with optimistic
  locking; 409 conflict modal (reload vs keep-mine, never silent overwrite); preview links;
  publish with version re-sync; revision history with preview + restore; keyboard shortcuts;
  unsaved-changes guard.

**PARTIAL** — see `TASKS.md` for the full matrix. Highlights: only 1 of ≥6 target themes bundled
(atlas); header/footer slot APIs exist but no builder UI; tokens API exists but no global-styles
editor UI; `sitemap.xml` advertised by robots.txt but not implemented (404); menus/reusable
components have tables but no API; Redis/BullMQ installed but unwired.

**NOT STARTED** — collections & forms (API+UI), animation runtime (GSAP package is a stub), HTML
ZIP importer (stub), plugin engine (stub), billing/quotas UI, super-admin UI, product landing
page, Docker/deployment configs (no Docker on this machine).

**BLOCKED** — none (Docker-dependent tasks are "not started", not blocked; they can run anywhere).

## 3. Demonstration walkthrough (verified working)

1. Open **http://localhost:3100/login** → sign in as `owner@yourcms.local`.
2. **Websites → + New website** → wizard step 1: name/slug/category → step 2: pick a theme (live
   catalog with page lists) → step 3: brand colors/fonts/contact → step 4: review → **Create
   website**. The site, theme pages and brand settings are created for real, then the builder opens.
3. **Builder**: drag blocks from the left library onto the canvas (or double-click one), click a
   block to select it, edit content/style/animation in the right inspector, switch desktop/tablet/
   mobile, undo/redo, watch autosave flip the badge to "Saved".
4. **History** → restore any revision; **Preview** → opens the tokened draft (`noindex`);
   **Publish** → the page goes live.
5. Visit **http://127.0.0.1:4100/s/<site-slug>** — the published site. Edit the draft again:
   the public page keeps showing the published snapshot (verified by `scripts/e2e-flow.mjs`).
6. **Media** → upload images (drag & drop), edit alt text, move folders; the media picker is wired
   into image props in the builder.
7. **Theme** → see the active theme, preview another theme's page plan, install it (edited pages
   are kept), reset header/footer slots.

_Not demonstrated on purpose: HTML ZIP import and plugin activation — not implemented yet._

## 4. Verification evidence (all executed 2026-12-10)

| Suite | Command | Result |
|---|---|---|
| Renderer (37-block parity, XSS, themes) | `node scripts/renderer-check.mjs` | **60/60 RENDERER OK** |
| Pages API lifecycle | `node scripts/api-check.mjs` | **18/18 SMOKE OK** |
| Media API (upload/quota/traversal/delete) | `node scripts/media-check.mjs` | **15/15 MEDIA OK** |
| Themes (catalog/install/preview/slots/tokens) | `node scripts/theme-check.mjs` | **11/11 THEMES OK** |
| Public site (render/preview/robots/404s) | `node scripts/public-check.mjs` | **17/17 PUBLIC OK** |
| End-to-end journey (create→publish→isolation) | `node scripts/e2e-flow.mjs` | **30/30 E2E OK** |
| Browser UI (puppeteer + system Chrome) | `~/.yourcms-dev/e2e/verify-ui.mjs` | **17/17 UI OK** |
| Builds | `pnpm build` (10 packages + API + web) | **✔ build complete** |
| Typecheck | `apps/web: npx tsc --noEmit`; `apps/api: tsc -p tsconfig.build.json` | clean |

Screenshots: `docs/screenshots/01-login.png` … `14-wizard.png` (real browser captures, including
the builder with canvas, selection, added block, saved state, dark mode and the public site).
API docs: http://127.0.0.1:4100/api/docs (Swagger, while the API runs).

### Known limitations & risks (details in KNOWN_ISSUES.md)

- Public pages currently render header/footer slots **live** (slot edits apply immediately, not on
  publish) — decide and document the intended semantics (P0-A.1).
- `sitemap.xml` 404s although robots.txt advertises it.
- Redis is unused at runtime: no response caching, no job queues yet; rate limiting is in-memory
  (per-process).
- MySQL here is 8.0.31 (no Intel macOS build of 8.4 exists); migrations/entities are 8.0-compatible.
- Editor canvas fidelity depends on block renderers' inlined `<style>` tags — verified identical to
  public output by construction (ADR-016), but no automated canvas-vs-public diff test exists yet.
- No Playwright suite yet; browser evidence comes from the external puppeteer script.

### Suggested next development prompt

Use `CONTINUATION_PROMPT.md` verbatim — it encodes the exact current state, the verified-complete
list (so nothing is rebuilt), and the prioritized task order (P0-A header/footer builders + global
styles + sitemap + menus, then P1 collections/forms/animation-runtime/importer/plugins/themes).

## 5. Weighted progress estimate

Weighted by the master prompt's acceptance criteria (not files/lines):

- P0 core vertical slice (register→create→theme→build→publish→public→isolation): **~95%**
  (remaining: header/footer builder UI, global styles UI, sitemap, menus decision).
- P1 differentiation (animations, importer, plugins, collections, forms, themes, SEO): **~10%**
  (animation config UI + tokens plumbing exist; runtime/importer/plugins/collections/forms not built).
- P2 SaaS (billing, quotas, super admin, domains flow, landing page): **~5%** (tables + platform
  module exist; no enforcement endpoints verified, no UI).
- Production readiness (tests, security sweep, performance, deployment): **~15%**.

**Overall: roughly 40% of the full master-prompt scope, with the entire P0 creation-to-publication
workflow demonstrably working end-to-end on this machine.**