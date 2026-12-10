# YourCMS — Architectural Decisions & Assumptions

## ADR-001 Public rendering is SSR + path-based/subdomain tenancy
- Published sites are rendered by Next.js App Router server components from immutable publication snapshots.
- Tenant resolution order: `X-Site-Host` (set by Nginx from `Host`) → custom domain match → platform subdomain (`<slug>.<PLATFORM_DOMAIN>`) → path fallback `/s/<slug>` for local development.
- Host header spoofing is mitigated by only accepting hosts configured in `PLATFORM_DOMAIN` / verified `site_domains`; the API never trusts a body/query tenant id without membership verification.
- No iframe-only rendering; renderer emits real semantic HTML.

## ADR-002 JSON content architecture
- `PageContent { schemaVersion, pageId, settings, blocks[] }` with recursive `ContentBlock`.
- Every block is validated against the registry definition (type, props zod schema, styles, responsive, animation).
- Unknown block types are preserved (round-tripped) but rendered as an inert fallback, never executed.
- Hard limits: nesting depth 12, 2000 blocks per page, 512 KB serialized document.

## ADR-003 One renderer for editor and published site
- `packages/renderer` exports `renderBlocks()` used by the public site, the preview and the builder canvas.
- Editor-only wrappers (selection outline, drop zones) are layered in the builder; they are never part of the renderer output.

## ADR-004 Theme engine is a content generator, not HTML
- A theme is JSON: `theme.json`, `styles.json`, `headers/*.json`, `footers/*.json`, `layouts/*.json`, `pages/*.json`.
- Activation is transactional: create missing pages, never overwrite user pages, never delete pages.

## ADR-005 Plugin model
- Bundled plugins (server-registered, typed, reviewed in-repo) may execute code inside the API/worker.
- Third-party plugins are **declarative only** (blocks defined as JSON + manifest), never executed. No `eval`, no `vm`.

## ADR-006 Billing & email adapters
- Billing: `MockProvider` (explicitly labelled local dev, never marks real payments) behind a provider interface with signed webhook verification.
- Email: `LocalMailAdapter` writes messages to `apps/api/storage/mail` and logs a redacted notice; no SMTP credentials are assumed.

## ADR-007 Storage adapters
- `local` (default) and `s3` (S3-compatible) behind one interface; generated storage keys; content-validated uploads.

## ADR-008 Job processing
- BullMQ queues (`imports`, `publishing`, `media`, `mail`) processed by `apps/worker`; API processes jobs inline when `WORKER_INLINE=true` (default in dev) so a single process suffices.

## ADR-009 Product branding
- Central config in `packages/config` reads `NEXT_PUBLIC_PRODUCT_NAME` / `PRODUCT_BRANDING_*`; no product name is hardcoded in app files.

## ADR-010 Error/contract conventions
- Errors: `{ statusCode, error: { code, message, details? }, requestId }`.
- Pagination: `{ items, meta: { page, pageSize, total, totalPages } }`.
## ADR-011 - Composite indexes are declared at class level only

**Context.** TypeORM's `@Index` decorator ignores every column but the first when it is placed on a *property* and given an array of columns:
`@Index("uq", ["a", "b"])` on `a` registers `["a"]` only, silently producing a one-column unique index. Our first generated migration proved it
(`uq_role_perms (roleSlug)`, `uq_site_settings_key (siteId)`, ...).

**Decision.** All multi-column indexes are declared on the *class* (`@Index("name", ["a", "b"], { unique: true })` directly above `@Entity`).
Property-level `@Index(name)` is only used for genuinely single-column indexes. `apps/api/scripts/emit-schema.ts` derives the DDL from
metadata for review, and the migration is generated from that output.

## ADR-012 — Packages compile to their own `dist`, consumed via `main`

**Context.** Running TypeScript sources directly (type-stripping or ts-node) broke NestJS DI
(`emitDecoratorMetadata` is not emitted) and made workspace specifiers unresolvable at runtime.

**Decision.** Every `packages/*` compiles with `rootDir: src`, `outDir: dist`, CommonJS, declarations
on. `package.json#main` points at `dist/index.js`. Each package resolves its siblings through their
emitted `.d.ts` (tsconfig `paths` -> `../../packages/<name>/dist/index.d.ts`), so a package can only
use a *built* dependency — the same contract an external consumer gets.

**Consequences.** `scripts/build.mjs` builds in dependency order (config, shared-types, validation,
design-tokens, block-registry, theme-engine, animation-engine, plugin-sdk, html-importer, renderer,
then apps). `pnpm build` = `node scripts/build.mjs`. No ts-node or path hooks at runtime.

## ADR-013 — Timestamps are owned by the application (`TimestampSubscriber`)

**Context.** MySQL 8.4 runs in strict mode; a NOT NULL `datetime` column without a server default
rejects inserts that omit it, and `DEFAULT CURRENT_TIMESTAMP` defaults are avoided for portability.

**Decision.** `TimestampSubscriber` stamps `createdAt` (on insert) and `updatedAt` (insert + update)
for every entity exposing those columns. Entities never compute these in services.

## ADR-014 — Guard dependencies live in a global module

**Context.** Nest instantiates a guard once per module that uses it. `SiteContextGuard` needs tenant
repositories, so a module that only declared its own entities failed to build the guard.

**Decision.** `TenantsModule` is `@Global()` and re-exports `TypeOrmModule`, making the tenant
repository set resolvable everywhere. New global guards must document their dependencies there.

## ADR-015 — Public site routes are served by the NestJS API at the root level (supersedes ADR-001's Next.js renderer plan)

**Context.** The frozen baseline planned a separate public renderer app on port 3101, but the
committed implementation serves published sites from the API (`apps/api/src/public-site`).
Registering `PublicSiteController` as a normal Nest controller put it under the `/api/v1` global
prefix, where its `*path` catch-all would (Express 5 matches in registration order) shadow every
later-registered API GET route, and `public-check.mjs` expects root-level `/s/<slug>` URLs.

**Decision.** `mountPublicRoutes()` (called from `main.ts` inside `createApp`) registers plain
Express layers on the same HTTP adapter *before* Nest's routes, guarded to skip `/api/*`:
`/media/*key`, `/s/:slug[/...]`, `/preview/:token[/...]`, `/robots.txt`, `/` and a host-resolved
fallback. The existing controller class is instantiated directly (single source of truth for
render/redirect/etag logic); `PublicSiteModule` no longer lists it as a controller. Port 3101 is
not used in development; the public site lives at `http://127.0.0.1:4100/s/<slug>` (or a custom
domain in production).

**Consequences.** One process serves dashboard API + public sites; cache/etag behaviour stays in
one place. Any future split into a separate renderer app must keep these exact URL contracts.

## ADR-016 — The builder canvas is a same-origin iframe rendering through `@yourcms/renderer`

**Context.** Requirement: editor preview must be byte-consistent with published output, without
shipping a second block rendering system, and responsive rules (viewport media queries inside the
renderer's CSS) must react to the simulated device width.

**Decision.** The canvas is an `<iframe>` whose document contains BASE_CSS + the site's token CSS +
the `renderBlocks()` output (block renderers inline their own `<style>` tags, so no extra CSS
pipeline is needed). Device widths resize the iframe element (desktop 100%, tablet 768px, mobile
390px) so the iframe's own viewport media queries drive the responsive output exactly like a real
visit. Editor affordances (hover/selection outlines, breadcrumb label, drag handle, drop
line/box, empty-container hints, inline `contenteditable`) live in a separate overlay layer inside
the same iframe and are injected/removed imperatively — they never touch the rendered HTML and are
never persisted into page JSON. Drag & drop uses native HTML5 events (palette items and the layer
handle are `draggable`); `dnd-kit` was deliberately not added (ADR keeps the dependency surface
small and the behaviour identical for this interaction model). The iframe is same-origin, so the
parent attaches listeners directly instead of postMessage plumbing.

**Consequences.** Public output and canvas output cannot drift (same function, same CSS inputs).
Inline text editing maps a small per-block-type table (element selector → prop path) and commits on
blur/Enter.

## ADR-017 — Dashboard stack: Next 15 App Router + Tailwind v4 + Zustand; palette via API

**Context.** The dashboard needs a professional SaaS shell and a heavy editor without duplicating
block metadata or rendering logic.

**Decision.** `apps/web` uses Next.js 15 (App Router, static + dynamic routes), React 19,
TypeScript, Tailwind CSS v4 (class-based dark mode via `@custom-variant`), and Zustand for editor
state. Workspace dependencies are limited to `@yourcms/renderer`, `@yourcms/design-tokens` and
`@yourcms/shared-types` — the block registry (which bundles zod schemas) is *not* imported by the
browser; the editor consumes `GET /api/v1/blocks/palette` (plain JSON metadata + defaults + prop
controls) so the canonical registry stays server-side and the bundle stays small (builder route
≈37 kB). Access tokens live in memory only; the refresh token is the API's HttpOnly cookie
(same-site localhost, `credentials: "include"`), with single-flight rotation and one 401 retry.

**Consequences.** Adding a block to the registry automatically extends the palette, inspector and
canvas with zero dashboard changes. The editor's optimistic concurrency uses the page `version`
from `GET /pages/:id`; because `@VersionColumn` increments on *every* page save (including
publish/restore), the toolbar re-fetches the version after publishing to avoid false 409s.

## ADR-018 — Shared website documents are versioned draft/published pairs (header, footer, styles)

**Context.** The global header, footer and design tokens were single-copy documents: editing them
in the dashboard changed published sites immediately, violating the publication-isolation rule
("unpublished global changes must not alter published websites"). Pages already had this model
(draft `content` + immutable `page_publications`), but documents had no publication table.

**Decision.** A unified `site_documents` table stores, per (site, kind∈{header,footer,styles}):
`draft`, `published`, `draftVersion`, `publishedVersion`. A bounded `site_document_revisions`
table (newest 100 per site+kind, changeKind autosave|publish|restore|theme) mirrors the page
revision model. Migration `1700000001000` backfills every legacy `site_themes.headerOverride/
footerOverride` and `global_styles.tokens` row as BOTH draft and published, so pre-existing live
sites are unchanged.

- `PublicRenderService.headerFooter()/tokensCss()` resolve ONLY published documents (legacy
  columns remain a defensive fallback for rows the backfill missed).
- Dashboard edits (`PUT /theme/slots`, `PUT /theme/styles`, `PUT /documents/:kind`) write drafts
  with optimistic locking (`expectedVersion` → 409). Publishing is explicit
  (`POST /theme/slots/publish`, `POST /theme/styles/publish`, `POST /documents/:kind/publish`).
- `reset-slots` and revision restore write DRAFTS only; the public site changes on the next publish.
- Theme install/activation applies the theme's defaults to BOTH sides (a fresh site is publicly
  coherent; re-activation re-applies defaults — parity with the legacy overwrite behaviour).
- Public ETags are now stable sha1 hashes of (page.id, publicationVersion, published document
  versions): conditional requests get real 304s and every publish invalidates caches, while draft
  autosaves do not churn the ETag.
- Document drafts are validated before save: header/footer trees run through the canonical
  `validatePageContent` pipeline; styles run through `designTokenSetSchema`.

**DTO pitfall (found while building this).** The global `ValidationPipe`
(`transform: true, enableImplicitConversion: true`) combined with `emitDecoratorMetadata`'s
`design:type` **Array** metadata corrupts plain-object array elements (`[block]` → `[[]]`).
Array-typed DTO properties must therefore be declared `unknown` (emits Object metadata, which
passes through untouched) with `@IsArray()` runtime checks; nested content is validated by the
service layer. Verified by matrix test against the installed class-transformer.

**Consequences.** One mechanism covers header, footer and tokens today and layouts/menus/
reusable-components later (kinds are extensible without schema changes). The dashboard builder
reuses the page editor for documents via `BuilderScope` (`/builder/header`, `/builder/footer`),
keeping a single editing system (product rule: no parallel editors).
