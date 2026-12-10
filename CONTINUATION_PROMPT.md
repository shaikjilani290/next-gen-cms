# CONTINUATION PROMPT — YourCMS (paste this at the start of the next session)

> Status as of 2026-12-10 (end of session 2). Do NOT re-do anything listed as COMPLETE.

## Read first (in this order)
1. `PROGRESS.md` — especially the "Session 2" section (environment migration, baseline fixes, dashboard, builder, verification results).
2. `TASKS.md` — authoritative per-feature statuses.
3. `DECISIONS.md` — ADR-015 (public routes served by the API at root level; port 3101 is NOT used), ADR-016 (builder canvas = same-origin iframe rendering via `@yourcms/renderer`; native HTML5 DnD, no dnd-kit), ADR-017 (dashboard stack; palette comes from `GET /api/v1/blocks/palette`; version re-sync after publish).
4. `KNOWN_ISSUES.md` and `TEST_REPORT.md`.

## Environment (macOS 12.7 Intel — the Windows setup notes no longer apply)
- Repo: `/Users/shaikjilani/Downloads/nextgencms/next-gen-cms`. pnpm 10.34.5 via corepack shim in `~/bin` (`export PATH="$HOME/bin:$PATH"` in every new shell).
- MySQL 8.0.31 project-local: `~/.yourcms-dev/mysql-8.0.31-macos12-x86_64/bin/mysqld --defaults-file=~/.yourcms-dev/my.cnf` (port 3308, data `~/.yourcms-dev/mysql-data`). Start it if `nc -z 127.0.0.1 3308` fails.
- Redis 7.2.7: `~/.yourcms-dev/redis-7.2.7/src/redis-server --port 6379 --bind 127.0.0.1 --save '' --appendonly no` (optional — the API does not use Redis at runtime yet).
- `apps/api/.env` exists (gitignored) with dev DB/JWT/seed credentials. Seed users: admin@yourcms.local / owner@yourcms.local / editor@yourcms.local (passwords in `.env` `SEED_*`).
- API: `cd apps/api && node dist/main.js` → port 4100 (health: `/api/v1/health`). Dashboard: `cd apps/web && npx next start -p 3100` (rebuild first with `npx next build` after changes). Public sites: `http://127.0.0.1:4100/s/<slug>`.
- Build: `pnpm build` (packages → api → web). Migrations: `cd apps/api && node scripts/migrations.mjs run`. Seed: `cd apps/api && node dist/database/seed.js`.

## Already COMPLETE and VERIFIED (do not rebuild)
- Backend baseline: auth/JWT+refresh rotation, RBAC (5 roles/25 perms), multi-tenancy, organizations, sites (+domains, settings), pages (CRUD, drafts, autosave revisions, optimistic locking 409, immutable publications, scheduled publish, preview tokens, slug-redirect records), media library (upload/quota/folders/alt/raw stream), themes (catalog, install-with-preview-plan, activation creating only missing pages, slots, tokens), JSON renderer (37 blocks, semantic HTML, injection-proof), public site serving at API root (`/s/:slug`, `/preview/:token`, `/robots.txt`, `/media/*`, host fallback), `GET /api/v1/blocks/palette`.
- Dashboard (`apps/web`): login/register/forgot/reset, shell (sidebar, org switcher, site switcher, ⌘K palette, dark mode), overview, websites, 5-step create wizard (site → theme w/ preview → brand → generate → auto-open builder), pages table (publish/unpublish/set-home/delete), theme library (install preview, slot reset), media library (grid/list, upload, folders, quota, edit/delete), site settings (general/domains/archive), account (profile/password/sessions/orgs).
- Visual builder: iframe canvas via the real renderer + tokens; block library (search/categories, drag + double-click add); layers tree (select/hover/move); schema-driven inspector (all prop-control types, style sections w/ desktop/tablet/mobile overrides, hideOn, animation config, lock); page settings when nothing selected; undo/redo; 2s autosave w/ expectedVersion; 409 conflict modal (reload vs keep-mine); preview link; publish (+version re-sync); revision history drawer w/ restore; keyboard shortcuts; beforeunload guard.
- Verification suites (all green on this machine): `node scripts/renderer-check.mjs` (60), `api-check.mjs` (18), `media-check.mjs` (15), `theme-check.mjs` (11), `public-check.mjs` (17), `e2e-flow.mjs` (30 — full create→theme→edit→preview→publish→public→re-edit→restore→isolation journey). Browser pass: puppeteer-core script at `~/.yourcms-dev/e2e/verify-ui.mjs` (17/17, screenshots in `docs/screenshots/`).

## NEXT TASKS — in priority order

### P0-A. Finish the builder surface (APIs mostly exist; UI missing)
1. **Header & footer slot builders**: reuse the builder infrastructure with scope=slot. APIs: `GET/PUT /api/v1/sites/:siteId/theme/slots` (updateSlots takes `{header?, footer?}` ContentBlock[]), `POST .../theme/reset-slots`. Public renderer already prefers slot overrides over theme layout defaults. Add a "Header"/"Footer" entry (e.g. `/sites/:siteId/builder/header`) that loads the current slot tree, edits with the same canvas/palette/inspector, and saves via updateSlots. Verify a published page picks up the new header only after the next publish (slots are NOT publication-snapshotted today — decide and document whether slot changes should apply immediately or on publish; current behaviour: immediately, since renderPage reads slots live).
2. **Global styles editor UI**: `GET/PUT /api/v1/sites/:siteId/theme/styles` (body = `{tokens: Partial<DesignTokenSet>}`). Build a token editor (brand colors, fonts, spacing, radius, shadows) on a `/sites/:siteId/styles` screen; canvas + public site already consume `tokensToCss(tokens.light)`.
3. **sitemap.xml**: `robotsTxt` already advertises `{origin}/sitemap.xml` but the route 404s. Implement it in `public-routes.ts`/`PublicRenderService` (list published pages of the resolved site; XML content type). Extend `scripts/public-check.mjs` with a sitemap PASS check.
4. **Navigation menus screen**: `menu.entity` + tables exist but there is NO API module. Decide: implement a minimal menus API (`/sites/:siteId/menus` CRUD) + UI, or wire the navbar block to page lists. Document the choice in DECISIONS.md.

### P1. Product differentiation
5. **Collections** (entities/tables exist, no API/UI): schema CRUD, entries, publish gating, `collection-list`/`collection-entry` blocks currently render empty shells server-side — the public renderer must fill them from published entries; add the visual binding selector in the inspector.
6. **Forms** (entities exist): form definitions, published versions, public submit endpoint (rate limit + honeypot + server validation), submissions dashboard + CSV export. `form` block renders a placeholder today — connect it to a real form id.
7. **Animation runtime**: `packages/animation-engine` is a stub. Implement the trusted GSAP/ScrollTrigger runtime served to published pages (loads only when a block has `animation`), respecting prefers-reduced-motion; keep user content declarative (no JS in JSON).
8. **HTML ZIP importer**: `packages/html-importer` is a stub; `import_jobs` table exists. Build the secure pipeline (zip-slip/bomb/traversal guards, PostCSS subset) + API + UI per master prompt Phase 17.
9. **Plugins**: `packages/plugin-sdk` stub; plugin/site_plugin tables exist. Controlled SDK + 8 bundled plugins + marketplace UI per master prompt Phase 18.
10. **More themes**: only `atlas` is bundled. Add ≥5 distinct themes (corporate, agency, portfolio, restaurant, SaaS, education…) — each `themes/<slug>/theme.json` validated by the existing manifest schema; test via `scripts/theme-check.mjs` pattern.
11. **Reusable components / saved sections**: table exists; API + UI missing.

### P2. SaaS commercialization
12. **Billing/quotas**: 4 plans + subscriptions seeded; `platform` module exists. Add entitlement enforcement endpoints (site/page/storage quotas, premium themes), usage dashboard, local-mock billing adapter (never fake real payments), webhook idempotency.
13. **Super admin UI**: platform stats + management modules per master prompt Phase 24, restricted to platform admins, audit-logged.
14. **Domains**: verification flow (TXT token), DNS instructions UI, SSL status representation, conflict prevention.
15. **Product landing page** (marketing site) per master prompt Phase 26.

### Cross-cutting (do alongside, not deferred)
- Security negative tests per master prompt Phase 27 (cross-tenant media, expired preview tokens, host header manipulation, quota bypass, XSS in content, unsafe uploads) — extend `scripts/e2e-flow.mjs` or add `scripts/security-check.mjs`.
- Playwright suite to replace the external puppeteer script (move `verify-ui.mjs` logic into `tests/e2e/` once `tests/*` workspace exists; `pnpm test:e2e` currently aliases `scripts/e2e-flow.mjs`).
- Wire Redis (ioredis/bullmq are installed but unused): response caching for public routes, job queues for publish/import, rate-limit store.
- Performance pass per master prompt Phase 28 (measure editor with a 200+ block page; code-split; indexes).

## Working rules (unchanged from master prompt)
- Preserve the frozen architecture: JSON content, one canonical block registry (server-side; palette via API), renderer emits semantic HTML without React, multi-tenancy mandatory, no WordPress clone, no user JS.
- Never reset the DB, never commit `.env`/secrets, never fabricate test results, update PROGRESS.md/TASKS.md after every increment, keep all six check suites green, and leave the app runnable.
- After any `apps/web` change: `cd apps/web && npx tsc --noEmit && npx next build`, restart `next start -p 3100`. After any API change: `cd apps/api && npx tsc -p tsconfig.build.json`, restart `node dist/main.js`, then re-run the relevant `scripts/*-check.mjs` + `scripts/e2e-flow.mjs`.