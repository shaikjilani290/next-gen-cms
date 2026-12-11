# YourCMS — Architecture

_Last rewritten: 2026-12-10 (session 3). This document reflects the code as it actually runs; the
session-1 stub (Nginx + worker + BullMQ topology) was never built and is superseded by what follows.
Decision rationale lives in `DECISIONS.md` (ADR-001…019); open gaps in `KNOWN_ISSUES.md`._

## 1. Topology

```mermaid
flowchart LR
  B[Visitor browser] -->|published sites / previews / media| A
  D[Dashboard browser] -->|Next.js app :3100| W[apps/web]
  W -->|fetch JSON + HttpOnly refresh cookie| A[NestJS API :4100]
  A --> M[(MySQL 8 — yourcms schema)]
  A --> S[(Storage: local disk or S3-compatible)]
  A -.->|installed, not yet used at runtime| R[(Redis :6379)]
```

- **One server process serves everything public**: the API (NestJS, port 4100) hosts both the
  versioned dashboard API under `/api/v1` **and** the root-level public-site routes (ADR-015).
  There is no separate renderer app and no port 3101.
- **The dashboard** (`apps/web`, Next.js 15 App Router, port 3100) is a pure client of the API;
  it never renders public site content itself.
- **Redis/BullMQ are dependencies but unwired** (KI-12): no queues, no server-side cache; the
  scheduler runs inline in the API process (`WORKER_INLINE=true`). There is no `apps/worker`.
- **Reverse proxy / TLS / custom domains** are production concerns documented but not deployed
  here (Phase 32 artifacts pending; no Docker on the dev machine).

## 2. Monorepo layout

```
apps/
  api/            NestJS 11 + TypeORM (MySQL). Modules: auth, blocks, collections, common,
                  components, database, documents, entities, forms, health, mail, media, pages,
                  platform, public-site, sections, sites, storage, tenants, themes
  web/            Next.js 15 App Router + React 19 + Tailwind v4 + Zustand (dashboard + builder)
packages/         (pnpm workspace; turborepo build order enforced by scripts/build.mjs)
  shared-types/     canonical JSON content model (ContentBlock, PageContent, AnimationConfig, …)
  validation/       zod pipelines: page content, block props, styles, animations, links, limits
  block-registry/   the ONE canonical block registry (38 blocks: schemas, defaults, palette
                    metadata — incl. `component-ref`, the linked reusable-component instance)
  renderer/         JSON → semantic HTML (no React). Block renderers inline their own <style>.
  design-tokens/    token sets, palettes, tokensToCss()
  theme-engine/     theme manifest schema, loader, install planner, starter-content generator
  animation-engine/ config collectors (browser-safe) + the trusted runtime IIFE (served verbatim)
  config/           env loading/validation (serverEnv), branding
  html-importer/    STUB (Phase 7 pending)
  plugin-sdk/       STUB (Phase 8 pending)
themes/
  atlas/            SaaS marketing theme (recipe-generated starter content)
  aurora/           animated agency showcase (inline content.blocks override; ADR-019 proof piece)
sections/           platform section library — 31 pre-designed media-free sections across 7
                    categories, boot-scanned + strictly validated, inserted as independent
                    copies (SECTION_LIBRARY.md)
scripts/            build.mjs, dev.mjs (watch mode), dev-services.sh / stop-services.sh,
                    and the verification suites (renderer/api/media/theme/public/e2e/documents/
                    animation/agency-theme-check.mjs)
docs/screenshots/   browser-verification evidence (session-2 + session-3 sets)
```

Build/run order: `pnpm build` → packages (topo) → API (`tsc`) → web (`next build`). Services and
health checks: `./scripts/dev-services.sh`.

## 3. Request surfaces (API process, port 4100)

**Dashboard API — `/api/v1/*`** (global prefix + URI versioning; JWT bearer access tokens,
HttpOnly refresh cookie scoped to `/api/v1/auth`, rotation with single-flight refresh on the
client):

- `/auth/*` register, login, refresh, logout, me, switch-organization, sessions, password
  change/forgot/reset, profile, email verify
- `/organizations/:id/*` members, sites, subscriptions, invitations
- `/sites/:siteId/*` pages (+revisions/publish/preview-link/schedule), media (+folders/usage/raw),
  themes (install/preview/slots/styles + publish endpoints), documents (draft/publish/revisions),
  reusable components (+published-map/revisions; publish requires `page:publish`), forms
  (+revisions/publish/submissions/CSV export), sections catalog (`GET /sections`, `GET
  /sections/:id`), domains, settings, blocks palette (`GET /blocks/palette`)
- **Unauthenticated exception**: `POST /api/v1/public/forms/:publicKey/submit` — public form
  submissions (ADR-021: published-only resolution, rate limiting, honeypot, server-side
  validation; JSON + urlencoded no-JS fallback)
- Guards: `JwtAuthGuard` → `SiteContextGuard` (tenant membership) → `PermissionsGuard`
  (5 roles / 25 permissions); every mutation audit-logged via `platform/AuditService`.

**Public surface — root level, mounted by `public-site/public-routes.ts` BEFORE Nest's router**
(ADR-015; handlers skip `/api/*` and fall through via `next()`):

| Route | Purpose |
|---|---|
| `/s/:slug[/…]` | site by path slug (local development routing) |
| `/:path…` (fallback) | host-resolved published pages (custom domains / platform subdomains) |
| `/preview/:token[/…]` | signed draft preview (sha256-hashed token, expiry, `noindex`) |
| `/media/*key` | stored objects (public media URLs; unguessable UUID keys) |
| `/c/:collectionSlug[/:entrySlug]` · `/s/:slug/c/…` | dynamic collection routes (ADR-022): generated listing/detail templates, hasRoutes-gated, published entries only |
| `/robots.txt`, `/sitemap.xml`, `/s/:slug/sitemap.xml` | SEO (sitemap: published + indexable only) |
| `/animation-runtime.js`, `/vendor/gsap.min.js`, `/vendor/ScrollTrigger.min.js` | platform-owned trusted JS (ADR-019), content-hashed ETags + 304s |
| `/form-runtime.js` | platform-owned trusted form runtime (ADR-021): fetch submissions, inline success/errors, preview-mode intercept |
| `/api/docs` | Swagger UI |
| `/api/v1/health` | health (DB + memory checks) |

Public HTML is rendered from **immutable publication snapshots** (`page_publications.content/seo`,
`isActive`), **published shared documents** (`site_documents.published`), hydrated **published
reusable components** (ADR-020), **published form definitions** (ADR-021) and **published
collection entries** (ADR-022) — drafts can never leak publicly. Responses carry a stable sha1
ETag over (page.id, publicationVersion, published doc versions, max resolved component version,
referenced-form version/disabled/key state, referenced-collection entry states): conditional
requests get real 304s and every publish (page, document, component, form, collection entry —
including archive/unarchive) invalidates caches.

## 4. Data model (61 tables = 60 app + `schema_migrations`)

Grouped by domain (exact names from `information_schema`):

- **Identity/access**: users, user_sessions, refresh_tokens, password_reset_tokens,
  email_verifications, roles, permissions, role_permissions
- **Tenancy/platform**: organizations, organization_members, feature_flags, platform_settings,
  platform_analytics_events, notifications, feedback_submissions, referrals, audit_logs
- **Sites**: sites, site_members, site_domains, site_settings, usage_records
- **Pages/publication**: pages, page_revisions, page_publications, page_seo, page_redirects,
  preview_tokens, publish_jobs
- **Shared documents (ADR-018)**: site_documents (draft/published pairs + version counters),
  site_document_revisions (bounded history), global_styles (legacy token mirror)
- **Themes**: themes, theme_versions, theme_templates, theme_page_definitions, site_themes
- **Blocks/navigation/components**: reusable_components + reusable_component_revisions (full
  ADR-020 versioning: draft/published pairs, version counters, status, bounded revisions,
  usage tracking), menus, menu_items (tables only — API pending)
- **Media**: media_files, media_folders
- **Forms (ADR-021, session 4)**: forms (draft `fields` JSON + `publishedFields` snapshot +
  version counters + status + server-managed honeypot in settings), form_revisions (bounded
  history), form_submissions (data JSON, status, salted sha256 ipHash, sanitized referrer/UA,
  spamScore); legacy `form_fields` table superseded by the JSON payload (retained, backfilled)
- **Collections (ADR-022, session 4)**: collections (schemaVersion lock + presentation
  settings), collection_fields (9 field types), collection_entries (draft `data` +
  `publishedData` snapshot + version counters + soft delete), collection_entry_revisions
  (bounded history)
- **Plugins/import (tables only — stubs, KI-7/KI-8)**: plugins, plugin_versions,
  plugin_settings, site_plugins, import_jobs
- **Billing (seeded; enforcement pending, KI-9)**: plans, subscriptions, coupons, billing_events

TypeORM entities live in `apps/api/src/entities` (40 entities); timestamps are stamped by a
global `TimestampSubscriber`; the only migration so far is `InitialSchema` + `SiteDocuments`
(run via `apps/api/scripts/migrations.mjs`; `synchronize` is NEVER used).

## 5. Content & block system (the frozen core)

- **One canonical registry** (`packages/block-registry`, 38 blocks). The dashboard never bundles
  it: the builder consumes `GET /api/v1/blocks/palette` (plain JSON: metadata, prop-control
  fields, defaults) — ADR-017.
- **Page content** = `{schemaVersion, pageId, settings, blocks[]}` (shared-types). Blocks carry
  `id, type, version, props, children?, styles?, responsive?, animation?, bindings?, locked?`.
- **Validation pipeline** (`packages/validation` + `PageContentService`): every save/publish/
  import runs `validatePageContent` against the live registry — strict props schemas, link/URL
  allow-lists, style validators, animation schema, limits (nesting depth ≤ 12, ≤ 2000 blocks,
  ≤ 512 KB). Invalid content is **rejected 400**, never degraded (session-3 data-loss fix).
- **Renderer** (`packages/renderer`): pure functions → semantic HTML5 (`<header>/<main>/<footer>`,
  landmarks, SEO head, JSON-LD). No React, no iframes in public output; every block renderer
  inlines its own `<style>`; all text escaped, all URLs/hrefs allow-listed (`javascript:`/`data:`
  rejected), CSS values shape-checked. The builder canvas reuses this exact code (ADR-016).

## 6. Visual builder (apps/web)

- **Scopes** (`BuilderScope`): page documents (`/sites/:id/builder/[pageId]`), shared documents
  (`/builder/header`, `/builder/footer`) and reusable components (`/builder/component/[cid]`) —
  one editing system, no parallel editors.
- **Canvas**: same-origin `<iframe>` whose document = BASE_CSS + site tokens + `renderBlocks()`
  output; editor affordances (hover/selection outlines, breadcrumb label, drag handle, drop
  indicators, empty-container hints) live in a separate overlay layer, never in page JSON.
  Device widths (100% / 768 / 390) resize the iframe so its viewport media queries drive the
  same responsive CSS the public site uses.
- **State** (Zustand `lib/editor/store.ts`): immutable tree ops (`lib/editor/tree.ts`), undo/redo
  (100 coalesced snapshots), clipboard, drag/drop target, dirty/save/conflict state. Native HTML5
  drag & drop with descendant-drop prevention.
- **Persistence**: 2s debounced autosave with `expectedVersion` optimistic locking; 409
  VERSION_CONFLICT → modal (reload server version vs explicit keep-mine; never silent overwrite);
  bounded revision history + restore (pages via `page_revisions`, documents via
  `site_document_revisions`); preview links (tokened, noindex); publish (with version re-sync —
  the `@VersionColumn` increments on every save, DE-2).
- **Inspector**: fully schema-driven from the palette (every prop-control type incl. repeaters +
  media picker), style sections with desktop/tablet/mobile overrides, hide-on toggles, animation
  config (preset/trigger/duration/delay/easing/distance/direction/stagger/repeat/yoyo/once +
  Replay/Remove), lock.
- **Global styles editor** (`/sites/:id/styles`): all seven token groups, per-token reset,
  draft/publish, import/export, live iframe preview through the real renderer.
- **Component surfaces** (ADR-020): library page, builder Components tab (Linked/Copy insert
  modes), component builder scope, inspector Linked-component panel (Detach/Edit), "Save as
  comp." for any selected block. The canvas hydrates refs from the published-component map with
  per-instance ids; unresolved refs show actionable warning boxes (public output drops them).
- **Form surfaces** (ADR-021): forms list page (8 starter templates), 3-tab editor (Fields with
  drag-reorder + property panel / Settings / Submissions with detail modal, bulk actions and
  formula-injection-guarded CSV export), preview modal, and a dedicated Form-picker inspector
  control for the Form block's `formId`. The canvas renders forms in **preview mode** (public
  keys stripped — the runtime never submits real data from the editor).
- **Collection surfaces** (ADR-022): collections list page + 3-tab editor (Entries with a
  dynamic per-type entry modal, Schema with reorderable field cards, Settings with presentation
  mappers), reserved `/c/` dynamic routes serving generated listing/detail templates through
  the page pipeline, a Collection-picker inspector control, and canvas hydration from the
  collection render-map (published entries — WYSIWYG of public output; unresolved refs show
  placeholders in the editor and nothing publicly).

## 7. Animation pipeline (ADR-019)

1. Users configure `AnimationConfig` JSON in the inspector (validated by `animationSchema` at
   save; **no user JavaScript ever** — product rule).
2. The renderer emits `data-anim` / `data-anim-trigger` + stable `yc-<blockId>` element ids.
3. On render, `applyAnimationRuntime()` injects a config JSON script + defer-ordered
   `/vendor/gsap.min.js`, `/vendor/ScrollTrigger.min.js`, `/animation-runtime.js` — only when the
   document contains animated blocks (published pages, previews, and the builder canvas alike).
4. The runtime (platform-owned IIFE) maps the 16 presets through a fixed trusted table onto
   GSAP/ScrollTrigger; contracts: content visible without JS (hidden states applied by JS only),
   `prefers-reduced-motion` skips everything, no duplicate init, failure-safe `clearProps`,
   `sync()/reinit()/replay()` for editor updates. GSAP 3.15.1 under the standard "no charge"
   license (free incl. commercial; license check recorded in ADR-019).

## 8. Theme system

- A theme = `themes/<slug>/theme.json` validated by `themeManifestSchema` (strict): manifest meta,
  design tokens (merged over `baseTokens`; dark auto-derived or explicit), styles (safe CSS +
  animation presets), layouts (slot recipes → navbar/footer trees), page definitions,
  requiredBlocks (registry-checked at install), optional collection seeds.
- **Install plan** (`planThemeInstall`) is deterministic and previewable; activation creates only
  MISSING pages (existing edited pages are never overwritten) and writes header/footer/styles
  documents (both draft and published — a fresh install is publicly coherent).
- Page content: either generated from slug recipes (`starter-content.ts`) or overridden inline
  via `content.blocks` in the page definition (aurora uses this for animated showcase content).
  Inline/slot blocks are stored unvalidated at install but MUST survive the strict save/publish
  validation — theme content is checked offline by `scripts/agency-theme-check.mjs`.
- **Gotcha**: `ThemeCatalog` scans `themes/` once at boot — restart the API after adding themes.

## 9. Media & storage

- `StorageService.current` → local driver (root `apps/api/storage`, traversal-safe keys) or S3
  driver (endpoint/bucket/credentials via env; forcePathStyle supported). Keys are
  server-generated UUID paths; client filenames are never trusted.
- Uploads: per-site quota accounting, MIME allow-list (images/pdf/csv/txt/zip; HTML/scripts
  rejected), alt/title/folder metadata, authenticated raw stream + public `/media/*key` URLs.
- Deleting media that published pages reference is allowed but flagged in the dashboard; the
  public renderer resolves media ids through a per-site map (unknown ids → safe fallbacks).

## 10. Security model (summary — full sweep pending, Phase 27)

- bcrypt (12 rounds) password hashing via `auth/PasswordService`; JWT access (short TTL,
  memory-only in the browser) + rotating HttpOnly/SameSite refresh cookies; sessions table with
  revoke. Preview/reset tokens stored sha256-hashed.
- RBAC: 5 roles / 25 permissions enforced server-side on every route (frontend guards are UX
  only); site-scoped context guard enforces tenant isolation (cross-tenant → 403/404, verified).
- Public surface: preview tokens hashed + expiring + noindex; publication snapshots immutable;
  renderer escapes all content and allow-lists URLs/CSS; helmet + CORS allow-list + in-memory
  rate limiting (Redis-backed limiting is KI-12 debt); uploads content-sniffed and size-capped.
- Form submissions (ADR-021): unguessable per-form publicKey resolving published definitions
  only (404 otherwise — existence never leaks); per-(form, IP) rate limit (10/min → 429 +
  Retry-After); 10 KB payload cap; server-side validation against published fields with
  named-pattern allow-list (custom user regex rejected); unknown keys stripped; server-managed
  honeypot (trips → silent spam storage); IPs stored only as salted sha256; redirects restricted
  to safe relative paths; CSV export formula-injection guarded.
- Secrets live only in gitignored `apps/api/.env`; no credentials in docs/logs/screenshots.

## 11. Known architectural gaps (tracked in KNOWN_ISSUES.md)

- Redis unwired: no server-side render cache (ETag/304 works; CDNs benefit), no queues,
  in-memory rate limits incl. form submission limiting (KI-12). Collections/menus/plugin/import
  tables exist without APIs or UI (KI-3, KI-5, KI-7, KI-8) — reusable components, the section
  library and forms landed in session 4. Billing enforcement pending (KI-9). Form retention
  purge is policy metadata only until a worker exists.
- `apps/web` has no Jest/Playwright coverage; browser E2E scripts live outside the repo until a
  `tests/` workspace exists (DE-3, DE-5). Single-node deployment assumptions (no horizontal
  scaling story yet beyond Redis work).

## 12. ADR index

ADR-001…014 — sessions 1–2 foundations (stack, tenancy, content model, renderer, publication
snapshots, storage, scheduler-inline, timestamps, guards). **ADR-015** public routes at the API
root (no 3101 app). **ADR-016** iframe canvas through the canonical renderer + native DnD.
**ADR-017** dashboard stack; palette via API; publish version re-sync. **ADR-018** versioned
shared documents (draft/published pairs, revisions, DTO array pitfall). **ADR-019** trusted GSAP
animation runtime (licensing, visibility contracts, builder sync). **ADR-020** reusable
components: follow-latest-published linking, safe fallbacks, hydration id maps, usage/delete
guards. **ADR-021** forms: published-snapshot versioning, hardened public submit endpoint,
trusted form runtime, preview-mode isolation. **ADR-022** dynamic collections: entry snapshot
versioning, reserved /c/ routes, generated templates through the page pipeline, builder-mode
placeholders.