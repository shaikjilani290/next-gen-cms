# TEST_REPORT.md — YourCMS verification evidence

_All results below were produced by executing the listed commands on this machine
(macOS 12.7 Intel, Node v24.22.1, pnpm 10.34.5, MySQL 8.0.31 :3308, Redis 7.2.7 :6379)
on **2026-12-10**. No result is estimated or fabricated._

## 1. Build & typecheck

| Command | Result |
|---|---|
| `pnpm install` | ✔ Done (707 packages resolved) |
| `pnpm build` (= `node scripts/build.mjs`: 10 packages → API → web) | ✔ build complete |
| `cd apps/api && npx tsc -p tsconfig.build.json` | ✔ clean |
| `cd apps/web && npx tsc --noEmit` | ✔ clean |
| `cd apps/web && npx next build` | ✔ Compiled successfully; 14 routes; builder route 37.1 kB (143 kB first-load) |

## 2. Automated check suites

| Suite | Command | Checks | Result |
|---|---|---|---|
| Renderer | `node scripts/renderer-check.mjs` | 60 | **RENDERER OK** — 37/37 registry parity, hostile content (`<script>`, `onerror=`, `javascript:`), unsafe links, all 7 atlas pages render as complete documents with landmarks/title/no executable scripts |
| Pages API | `node scripts/api-check.mjs` | 18 | **SMOKE OK** — login, site list, page create/homepage-protection/round-trip/content-binding, stale write 409, draft save, publish, revisions (list omits content), preview link, schedule, unknown block 400, delete, gone 404 |
| Media API | `node scripts/media-check.mjs` | 15 | **MEDIA OK** — login, PNG upload (sharp dims), library listing, quota accounting, alt text, folders, move, raw download match, HTML upload rejected 400, client filename cannot escape storage root, stored name sanitised, traversal cleanup, delete, 404 |
| Themes | `node scripts/theme-check.mjs` | 11 | **THEMES OK** — catalog, detail preview, site create, install (7 pages created), homepage real blocks, re-install creates no duplicates, header tree, design tokens, token update, header restore, unknown theme 404 |
| Public site | `node scripts/public-check.mjs` | 17 | **PUBLIC OK** — site create, theme install, unpublished site 404, all pages publish, homepage renders (landmarks, lang, title), no foreign-origin URLs, content-type, sub-page renders, unknown page 404, robots.txt, unknown host 404, preview link + noindex draft render |
| E2E journey | `node scripts/e2e-flow.mjs` (`pnpm e2e:flow` / `pnpm test:e2e`) | 30 | **E2E OK** — login → org → site create → theme install (7 pages) → homepage draft load → draft edit (v2) → stale write 409 VERSION_CONFLICT → preview link (200, shows draft marker, noindex) → publish (v1) → **version re-sync after publish** → public homepage renders with marker → indexable → semantic landmarks → sub-page public → second draft save (v4) → **published output unchanged after draft edit** → revisions recorded → revision restored (v5) → restored draft lacks marker → new page created → unpublished page 404s publicly → second account registered → cross-tenant page access denied (404) |

Public media URL round-trip (manual, post-fix): uploaded a 1×1 PNG, fetched its
`http://localhost:4100/media/sites/<siteId>/<yyyy-mm>/<uuid>.png` URL → **200 image/png 70 B**, then
deleted. This verified the rebuilt local storage driver's public serving path.

## 3. Browser verification (real Chrome via puppeteer-core)

Script: `~/.yourcms-dev/e2e/verify-ui.mjs` (external to the repo — see KNOWN_ISSUES DE-3).
Screenshots: `docs/screenshots/*.png` (14 real captures).

| Step | Result |
|---|---|
| Login page renders (email/password inputs) | PASS — `01-login.png` |
| Real login as seeded owner → redirect to /sites, site list renders | PASS — `02-sites.png` |
| Pages table renders for the demo site | PASS — `03-pages.png` |
| Builder opens; canvas iframe present | PASS — `04-builder.png` |
| Canvas renders document blocks (12 `yc-` elements) | PASS |
| Click-to-select innermost block (`yc-hero-…`) | PASS — `05-builder-selected.png` |
| Palette double-click adds a block (10 → 11 `.yc-block`) | PASS — `06-builder-added.png` |
| Undo restores block count (11 → 10) | PASS |
| Save draft → status badge shows "Saved" | PASS — `07-builder-saved.png` |
| Media library renders | PASS — `08-media.png` |
| Theme library renders (atlas listed) | PASS — `09-themes.png` |
| Site settings render (post-fix) | PASS — `10-settings.png` |
| Account renders | PASS — `11-account.png` |
| Dark mode toggles (`html.dark`) | PASS — `12-dark-sites.png` |
| Public site renders in browser (landmarks + block markup) | PASS — `13-public-site.png` |
| Wizard step 1 renders | PASS — `14-wizard.png` |

**UI VERIFICATION OK (17/17).**

Bugs found and fixed by this browser pass (all re-verified green afterwards):
1. Site settings/pages/builder crashed or showed blanks — `GET /sites/:siteId` returns
   `{site, role, siteRole}` and the frontend treated it as the site itself (`name.trim()` on
   undefined). Fixed by unwrapping `json.site ?? json` in all three call sites.
2. Adding a Heading from the palette produced an invisible block — registry `defaults` omit the
   `text` key (the placeholder lives in prop metadata). Fixed: `addBlock` now merges field-level
   defaults for keys absent from block defaults.
3. Palette "add inside container" logic passed a block **id** where a block **type** was expected.
   Fixed in `left-panel.tsx` (container selection appends inside; otherwise sibling-after).
4. Toolbar publish left a stale `expectedVersion` (server `@VersionColumn` increments on the
   publish save) → next autosave would 409. Fixed: publish re-fetches the page and re-syncs.

## 4. Manual smoke (during development)

- `GET /api/v1/health` → `{status:"ok", database:"up"}` with MySQL on 3308.
- Migration run applied `InitialSchema1700000000000` (55 tables + `schema_migrations`).
- Seed created 3 users, 25 permissions, 5 roles, 4 plans, org `studio`, site `studio`.
- Scheduled publish observed live in API logs: `PagesScheduler … Published 1 scheduled page(s)`.
- Swagger UI reachable at `/api/docs`.

## 5. Not yet covered (planned)

- Playwright E2E (mobile viewports, full 46-step master-prompt journey) — DE-3 in KNOWN_ISSUES.
- Canvas-vs-public HTML diff test — DE-1.
- Security negative-test sweep (host-header manipulation, quota bypass, XSS per prop type,
  malicious archives) — Phase 27.
- `pnpm audit` dependency review.
- Jest unit specs for `apps/web` (tree ops, store) and remaining API services.
- Performance measurements (large documents, editor responsiveness, public cache behaviour).

## 6. How to re-run everything

```bash
export PATH="$HOME/bin:$PATH"
# services (if not running)
~/.yourcms-dev/mysql-8.0.31-macos12-x86_64/bin/mysqld --defaults-file=~/.yourcms-dev/my.cnf &
~/.yourcms-dev/redis-7.2.7/src/redis-server --port 6379 --bind 127.0.0.1 --save '' --appendonly no &
# build + boot
pnpm build
(cd apps/api && node dist/main.js &)          # API :4100
(cd apps/web && npx next start -p 3100 &)     # dashboard :3100
# suites
node scripts/renderer-check.mjs && node scripts/api-check.mjs && node scripts/media-check.mjs && \
node scripts/theme-check.mjs && node scripts/public-check.mjs && node scripts/e2e-flow.mjs
# browser pass (needs Chrome + puppeteer-core installed under ~/.yourcms-dev/e2e)
node ~/.yourcms-dev/e2e/verify-ui.mjs
```