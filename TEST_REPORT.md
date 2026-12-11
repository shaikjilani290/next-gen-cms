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

## 6. Session 3 additions (2026-12-10) — global document isolation, header/footer builders, global styles, sitemap, animation runtime

### New automated suites

| Suite | Command | Checks | Result |
|---|---|---|---|
| Documents & sitemap | `node scripts/documents-check.mjs` (`pnpm documents:check`) | 55 | **DOCUMENTS OK** |
| Animation runtime | `node scripts/animation-check.mjs` (`pnpm animations:check`) | 36 | **ANIMATION OK** |
| Aurora agency theme | `node scripts/agency-theme-check.mjs` (`pnpm agency:check`) | 39 | **AGENCY THEME OK** |

Coverage: header draft save → public unchanged (isolation) → publish → public changed; stale
`expectedVersion` → 409 VERSION_CONFLICT; revision history (theme-default + autosave + publish
snapshots, list omits content); restore → draft reverts while published output stays; republish →
public reverts; footer isolation; styles token isolation (draft color not served, published color
served after publish); sitemap.xml serves XML with published routes only (draft page excluded,
preview excluded, site-scoped); robots.txt behaviour unchanged; cross-tenant document read/write
→ 404; invalid block / missing blocks / invalid tokens → 400 with proper codes; stable ETag across
fetches; conditional GET → 304 (via raw http — undici injects `cache-control: no-cache`); publish
invalidates the ETag; legacy `/theme/slots` + `/theme/slots/publish` + `/theme/reset-slots` +
`/theme/styles` parity (theme-check compatibility preserved).

### Regression re-runs (session-3 code base)

| Suite | Result |
|---|---|
| renderer-check | RENDERER OK (60) |
| api-check | SMOKE OK (18) |
| media-check | MEDIA OK (15) |
| theme-check | THEMES OK (11) |
| public-check | PUBLIC OK (17) |
| e2e-flow | E2E OK (30/30) |
| documents-check | DOCUMENTS OK (55/55) |
| animation-check | ANIMATION OK (36/36) |
| agency-theme-check | AGENCY THEME OK (39/39) |
| **Totals** | **281 automated checks green** |

### Browser verification (session 3)

Script: `~/.yourcms-dev/e2e/verify-global-docs.mjs`; screenshots in `docs/screenshots/session-3/`.

| Step | Result |
|---|---|
| Sidebar exposes Header / Footer / Global styles | PASS ×3 |
| Header builder opens; canvas renders theme header via real renderer | PASS |
| Document info panel (versions + state) when nothing selected | PASS |
| Palette double-click adds Badge to header draft (1→2 blocks) | PASS |
| Autosave fires; toolbar shows "Saved" | PASS |
| **Public page byte-identical after draft save (isolation)** | PASS |
| Toolbar Publish → public page now contains the badge | PASS |
| Revision drawer lists theme + autosave + publish snapshots | PASS |
| Global styles page renders all sections + live preview | PASS |
| Primary color edited through React-controlled input | PASS |
| "Unsaved" indicator → Save draft → "Unpublished changes" badge | PASS |
| **Public tokens unchanged by draft (isolation); old primary still served** | PASS |
| Publish → public page serves the new primary | PASS |
| Themes page: Edit header/footer links; no stale unpublished badge | PASS |

**GLOBAL DOCS UI OK (24/24).** Session-2 suite `verify-ui.mjs` re-run after the builder
generalization: **17/17 UI OK** (no regressions).

Animation runtime pass — script: `~/.yourcms-dev/e2e/verify-animations.mjs`; screenshots
`docs/screenshots/session-3/15-animated-public.png`, `16-reduced-motion.png`,
`17-builder-animations.png`:

| Step | Result |
|---|---|
| Published animated page: vendor gsap + ScrollTrigger + runtime load | PASS ×3 |
| Config JSON carries entries; runtime initializes animated blocks (3 marked) | PASS ×2 |
| On-load animation completes with content visible (computed opacity 1) | PASS |
| **Served HTML contains no inline `opacity:0` hiding (visible without JS)** | PASS |
| Served HTML keeps `data-anim` markers | PASS |
| Reduced-motion emulation: runtime loads but initializes nothing; content visible | PASS ×3 |
| Builder canvas: gsap + runtime loaded inside iframe; config synced (3 entries); blocks initialized | PASS ×4 |
| Canvas painted + editor overlay intact (animations don't break selection/drag layers) | PASS |
| Replay event dispatched safely through the inspector event bus; no errors after | PASS ×2 |
| Zero page errors; zero unexpected console errors (favicon + pre-login refresh 401 benign) | PASS ×3 |

**ANIMATION UI OK (25/25).**

Aurora agency-theme pass — script: `~/.yourcms-dev/e2e/verify-aurora.mjs`; screenshots
`docs/screenshots/session-3/18-aurora-home.png`, `19-aurora-work.png`, `20-aurora-reduced.png`,
`21-aurora-builder.png`:

| Step | Result |
|---|---|
| Install creates exactly 4 pages, no warnings; re-install idempotent | PASS (agency-check) |
| Homepage content carries 17 animation entries; inline theme content used | PASS (agency-check) |
| Published HTML: aurora copy + config JSON + vendor/runtime scripts + `data-anim` markers + dark footer slot + navbar links | PASS (agency-check) |
| Published tokens (aurora violet oklch primary) stored + published on install | PASS (agency-check) |
| Public home: hero runtime-initialized, text-reveal completes visible (opacity 1) | PASS |
| Display serif typography applied to hero heading | PASS |
| /work: parallax band initialized AND transformed by scroll; testimonials stagger initialized | PASS ×3 |
| Reduced motion: nothing initialized (0 marked), hero immediately visible | PASS ×2 |
| Builder canvas: runtime initialized 17 animated blocks, hero visible, editor overlay intact | PASS ×3 |
| Zero page errors across all passes | PASS |

**AURORA UI OK (14/14 browser + 39/39 agency-check).**

Builds: `pnpm build` green; `apps/web` `next build` lists `/sites/[siteId]/builder/header`,
`/sites/[siteId]/builder/footer`, `/sites/[siteId]/styles`; API `tsc -p tsconfig.build.json` clean.

### Bugs found & fixed during session 3 (with evidence)

1. **ValidationPipe corruption of array DTO props** — `PUT /theme/slots` returned 400
   INVALID_CONTENT ("Expected object, received array") for perfectly valid blocks. Matrix-tested
   class-transformer: `design:type` Array + `enableImplicitConversion` maps object elements to
   `[]`; Object/no metadata passes through. Fix: `UpdateSlotsDto.header/footer` typed `unknown`
   with `@IsArray()` + service-layer validation (ADR-018 documents the pitfall).
2. **Unstable public ETag** — was `randomUUID()` per request, making 304/caching impossible.
   Replaced with a stable sha1 over published-state identifiers; documents-check asserts
   stability, 304, and invalidation on publish.
3. **304 test artifact** — node fetch (undici) injects `cache-control: no-cache`, which per the
   `fresh` module legitimately yields 200. Verified with curl + raw http (both 304); the suite now
   uses raw `http.request` for the conditional test. Server behaviour is spec-compliant; no
   product change needed.
4. **CRITICAL silent data loss in `PageContentService.normalize()`** — found while testing the
   animation runtime: a PATCH with an invalid `animation.preset` ("explode") returned **200 and
   wiped the page to an empty document**. Root cause: `validatePageContent` returns
   `content: undefined` on any schema error, and normalize's `result.content ?? emptyContent`
   fallback treated *invalid* content like *missing* content. Any bad props/styles/animation on
   save would have destroyed the page. Fix: normalize now throws 400 INVALID_CONTENT (same
   contract as the strict gate); only null/undefined payloads normalise to empty. Regression
   checks in animation-check: "invalid preset rejected 400" + "content intact after rejected save
   (4 blocks)" + "rejected save did not bump version".

## 8. Session 4 additions (2026-12-10) — reusable component system (P1-B2 / ADR-020)

### New automated suite

| Suite | Command | Checks | Result |
|---|---|---|---|
| Reusable components | `node scripts/components-check.mjs` (`pnpm components:check`) | 54 | **COMPONENTS OK** |

Coverage: palette exposes `component-ref` (38 blocks); component create/list/publish/
published-map/revisions; unknown block type + schema-invalid props → 400 INVALID_CONTENT;
unknown component ref → 400 COMPONENT_REF_UNKNOWN; cycle A→B→A → 400 COMPONENT_CYCLE; page
with draft-only ref publishes but public output never leaks draft content (isolation) and drops
unresolved refs; component publish → public follows latest (documented semantics); draft edit →
public unchanged → tokened preview shows draft (WYSIWYG, noindex) → publish updates public;
stale write → 409 VERSION_CONFLICT; revision history (create/update/publish kinds, content
omitted in list) + restore into draft + republish; usage lists referencing pages (draft +
published scopes); delete blocked 409 COMPONENT_IN_USE while used; detach (expand published
content with fresh ids) → page independent of later component v3 publish; usage stops counting
the detached page; double reference renders unique DOM ids (no duplicates) + content twice;
component publish changes the page ETag; conditional GET → 304; archive lifecycle (resolves →
archived → falls back safely → unarchive → republish works); page publish rejects archived refs
(400 COMPONENT_REF_ARCHIVED); cross-tenant component read/list → 404; editor publish → 403
(page:publish enforced); unused component delete → 200.

### Browser pass (session 4)

Script: `~/.yourcms-dev/e2e/verify-components.mjs`; screenshots
`docs/screenshots/session-4/01..10`.

| Step | Result |
|---|---|
| Library page renders; sidebar Components nav entry | PASS ×2 |
| Create via modal → lands in component builder with seed heading | PASS |
| Edit heading via inspector → dirty badge → Save → "Saved" | PASS ×3 (incl. probes) |
| Publish component → "Published" badge | PASS |
| Homepage builder: select hero → "Save as comp." → toast | PASS |
| Components tab lists both components | PASS |
| Linked insert hydrates published content in canvas (marker visible) | PASS |
| Instance click → Linked component panel (name + Detach + Edit) | PASS ×2 |
| Page publish → public site shows component content (no warning box) | PASS ×2 |
| Detach → content stays visible, panel clears | PASS ×2 |
| Copy insert → second independent instance (2 occurrences) | PASS |
| Draft detach+copy saved → public unchanged (isolation, 1 occurrence) | PASS |
| Zero page errors | PASS |

**COMPONENTS UI OK (21/21).**

Regression at checkpoint: 10 suites green — renderer 60, api 18, media 15, themes 11, public 17,
e2e 30, documents 55, animation 36, agency-theme 39, components 54 → **335 automated checks**;
browser totals **101** (verify-ui 17 + verify-global-docs 24 + verify-animations 25 +
verify-aurora 14 + verify-components 21). `pnpm build` green; web build lists
`/sites/[siteId]/builder/component/[componentId]` + `/sites/[siteId]/components`.

### Defects found & fixed during the increment
1. **ValidationPipe array-DTO corruption (recurrence of the ADR-018 pitfall)**: first component
   smoke test returned 400 INVALID_CONTENT ("Expected object, received array") — `blocks?:
   unknown[]` DTO props emit Array design-type metadata and get corrupted by
   `enableImplicitConversion`. Fixed with `unknown` + `@IsArray()` + service-layer validation,
   with an in-code comment so the next DTO author sees the trap.
2. Server `hydrate()` short-circuit only scanned TOP-LEVEL refs — nested refs (inside sections/
   columns) would have skipped hydration. Fixed with a deep `containsRef` scan before the
   component query.
3. (Test-harness) verify-components "component draft saved" flaked once on a timing race; added
   explicit dirty-badge + button-state probes — deterministic since.

### Section library (P1-B2 remainder)

| Suite | Command | Checks | Result |
|---|---|---|---|
| Sections catalog | `node scripts/sections-check.mjs` (`pnpm sections:check`) | 22 | **SECTIONS OK** |

Coverage: 31 catalog files pass strict offline validation (metadata shape, unique
pattern-conforming block ids, STRICT `validatePageContent` against the live registry, zero
external http(s) URLs, 17 animated sections, ≥6 categories); API list (metadata-only items +
categories), detail (full block tree, blockCount matches), unknown id → 404
SECTION_NOT_FOUND, unauthenticated → 401; end-to-end: section blocks embedded into a page
draft with fresh ids (strict validation passes), published, public HTML renders the section
copy.

Browser pass: `~/.yourcms-dev/e2e/verify-sections.mjs` — **10/10**: Sections tab renders
catalog + copy-semantics note; category filter narrows the list; preview modal opens and the
iframe renders real footer content through the canonical renderer; row-click insert places the
hero copy in the canvas; toast confirms copy semantics; save+publish → public page shows the
inserted section; zero page errors. Screenshots `docs/screenshots/session-4/11..13`.

Test-harness defect fixed during this pass: the modal visibility probe used `offsetParent`,
which is null for `position: fixed` elements — matched by dialog content instead.

Regression at checkpoint: 11 suites green — renderer 60, api 18, media 15, themes 11, public 17,
e2e 30, documents 55, animation 36, agency-theme 39, components 54, sections 22 →
**357 automated checks**; browser totals **111** (verify-ui 17 + verify-global-docs 24 +
verify-animations 25 + verify-aurora 14 + verify-components 21 + verify-sections 10).
`pnpm build` green; web typecheck clean.

### Visual form builder (P1-C1 / ADR-021)

| Suite | Command | Checks | Result |
|---|---|---|---|
| Forms | `node scripts/forms-check.mjs` (`pnpm forms:check`) | 96 | **FORMS OK** |

Coverage: field/settings validation matrices (13 types, duplicate/bad keys, select-without-
options, options-on-text, custom-regex rejection, absolute/javascript redirects, bad notify
email); server-managed honeypot (client value ignored); optimistic locking 409; empty-form
publish rejection; publish lifecycle + publicKey issuance; public submissions — valid JSON
(200 + successMessage + safe redirect), 5 invalid classes (400 + per-field errors), unknown-key
stripping, honeypot trip (success answer, spam storage), urlencoded no-JS fallback (303 →
/thanks; thank-you HTML without redirect), rate limiting (10 allowed then 429 + Retry-After),
cross-tenant list 404, unknown publicKey 404; submissions management (counts, spam filter,
data search, detail with 12-char hashed-IP prefix and no raw hash, status update, bulk status,
CSV header + `'=CMD()` formula guard + RFC4180 quoting + private-column exclusion); lifecycle
(duplicate → draft copy → clean delete; archive blocks submissions 404 + delete guard 409 +
unarchive restores; page-reference delete guard 409 → unref → delete 200); revisions (≥3
snapshots, content omitted in list, restore bumps draft + keeps fields); permissions (editor
creates 201 but publish 403 via page:publish); end-to-end render (action URL with real
publicKey, `data-yc-form-runtime`, honeypot input, tel/date inputs, hidden managed value
`landing-page`, two-column grid, success message, runtime script injection, submission through
the rendered action, hidden-field fallback in stored data, ETag invalidation on form publish
AND archive, archived "no longer accepting" notice, preview-mode rendering with no live
action, unpublished ref renders no form publicly); published-map shape/scoping (drafts
excluded).

Browser pass: `~/.yourcms-dev/e2e/verify-forms.mjs` — **24/24**: forms list + sidebar entry;
template creation → editor; field type select + add + rename; settings tab (incl. managed
honeypot note); save/publish toasts; preview modal renders real form markup; revision history;
builder insertion (dblclick → `yc-form` placeholder block) + Form picker selection + canvas
form render; **real public submission with inline runtime success** ("Thanks for reaching
out — we reply within one business day."); submissions dashboard row + detail modal + mark
read; CSV button; zero page errors. Screenshots `docs/screenshots/session-4/14..19`.
A 22/22 marker smoke test during development validated every rendered field type, layout,
help/error hooks and both submission fallbacks.

Defects found & fixed during this increment (product): (1) a Form block with empty `formId`
rendered literally nothing on the builder canvas — probes proved the block was in the store
but invisible; builder mode now renders an actionable dashed placeholder (public output
unchanged, still renders nothing). (2) Renaming the Components tab label to "Comps" broke
verify-components' exact-text tab click (13/21) — restored "Components" (21/21).

Regression at checkpoint: **12 suites green → 453 automated checks**; all **7 browser suites
re-run green → 135 checks** (verify-ui 17 + verify-global-docs 24 + verify-animations 25 +
verify-aurora 14 + verify-components 21 + verify-sections 10 + verify-forms 24). `pnpm build`
green; web typecheck clean.

### Dynamic collections (P1-C2 / ADR-022)

| Suite | Command | Checks | Result |
|---|---|---|---|
| Collections | `node scripts/collections-check.mjs` (`pnpm collections:check`) | 117 | **COLLECTIONS OK** |

Coverage: collection CRUD + slug/name/settings validation (auto-slug, pattern rejection,
duplicate 409, create-time shape-only settings vs update-time field-ref validation);
field-schema matrices (9 types, duplicate/bad keys, select-without-options, options-on-text,
self/missing reference targets) + schemaVersion locking 409; entries — auto-slug from
titleField with collision suffixes, explicit slug, 6 invalid-data classes (400 + per-field
errors), unknown-key stripping, version locking, slug immutability once published
(SLUG_LOCKED), publish snapshots, **draft-edit isolation** (publishedData untouched),
archive/unarchive (public 404 → restored), soft delete, revisions (create/update/publish/
restore, content omitted in list, restore reverts draft only); render-map (published entries
only, presentation resolution); public dynamic routes — listing (h1, description, cards,
links, covers, dates, draft exclusion, newest-first order), detail (h1, back link, meta time,
cover, body paragraphs, excerpt lead, dl rows incl. select labels/Yes-No/url/reference link
to published author entry, presentation fields excluded from dl), 404s (unknown collection/
entry/draft entry/routes-off despite published entry → enable → 200), empty-listing message,
ETag stability + invalidation on entry publish + raw-http 304s, sitemap inclusion/exclusion;
page-embedded blocks (cards render, filterField/filterValue, pageSize slicing, unresolved
ref + collection-entry render NOTHING publicly, page ETag tracks referenced collection
state); permissions (editor creates but publish 403 via page:publish; cross-tenant list +
render-map 404); reserved `/c/` page-slug guard (create + update 400 RESERVED_SLUG);
collection delete cascade (detail + entries 404 after).

Browser pass: `~/.yourcms-dev/e2e/verify-collections.mjs` — **27/27**: list page + sidebar
entry; creation modal with auto-derived slug; schema tab (add/configure/retype fields, save);
settings tab (routes toggle, field mappers, presentation save); entry modal (aria-labelled
dynamic controls) create+publish; revision history drawer; public listing + detail rendered
in-browser; builder collection-list insertion → unbound placeholder → Collection picker →
canvas hydrates the real published entry card → page save; zero page errors. Screenshots
`docs/screenshots/session-4/20..26`.

Defects found & fixed during this increment (product): (1) create-time settings validation
rejected field references before fields existed (collections are created, THEN schemad) —
split shape-only vs reference-checked validation; (2) `publishedAt` second precision made
same-second publishes tie (arbitrary listing order) — datetime(3) + deterministic slug
tiebreaks in renderer sorts; (3) detail excerpt lead never rendered when excerptField set
(inverted condition) + `slug` data field leaked into the dl — both fixed; (4) page-embedded
collection-list missed entry-image media ids (buildMediaMap now takes explicit extra ids);
(5) reference links rendered for route-disabled targets — gated on hasRoutes.
(Test-harness note: entry-modal fields are aria-labelled controls, not label-wrapped —
verification targets them by aria-label.)

Regression at final checkpoint: **13 suites green → 570 automated checks**; all **8 browser
passes green → 162 checks** (verify-ui 17 + verify-global-docs 24 + verify-animations 25 +
verify-aurora 14 + verify-components 21 + verify-sections 10 + verify-forms 24 +
verify-collections 27). `pnpm build` green; web typecheck clean.

## 7. How to re-run everything (session 4 state)

```bash
export PATH="$HOME/bin:$PATH"
# services (if not running — they do not survive a machine reboot)
./scripts/dev-services.sh            # or: --build for a full rebuild first
# build + boot (if services already up)
pnpm build
(cd apps/api && node dist/main.js &)          # API :4100
(cd apps/web && npx next start -p 3100 &)     # dashboard :3100
# suites (570 checks)
node scripts/renderer-check.mjs && node scripts/api-check.mjs && node scripts/media-check.mjs && \
node scripts/theme-check.mjs && node scripts/public-check.mjs && node scripts/e2e-flow.mjs && \
node scripts/documents-check.mjs && node scripts/animation-check.mjs && \
node scripts/agency-theme-check.mjs && node scripts/components-check.mjs && \
node scripts/sections-check.mjs && node scripts/forms-check.mjs && node scripts/collections-check.mjs
# browser passes (need Chrome + puppeteer-core under ~/.yourcms-dev/e2e; 162 checks)
node ~/.yourcms-dev/e2e/verify-ui.mjs
node ~/.yourcms-dev/e2e/verify-global-docs.mjs
node ~/.yourcms-dev/e2e/verify-animations.mjs
node ~/.yourcms-dev/e2e/verify-aurora.mjs
node ~/.yourcms-dev/e2e/verify-components.mjs
node ~/.yourcms-dev/e2e/verify-sections.mjs
node ~/.yourcms-dev/e2e/verify-forms.mjs
node ~/.yourcms-dev/e2e/verify-collections.mjs
# shutdown (ownership-verified)
./scripts/stop-services.sh
```