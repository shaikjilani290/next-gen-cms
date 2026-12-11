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

## ADR-019 — Animations run through a trusted, platform-owned GSAP runtime

**Context.** The builder could already configure `AnimationConfig` JSON (preset/trigger/duration/
easing/distance/stagger/repeat/yoyo/once/scrollStart — validated by `animationSchema` at save) and
the renderer emitted `data-anim`/`data-anim-trigger` attributes, but nothing consumed them:
`packages/animation-engine` was a stub and configured animations never played.

**Decision.** One trusted runtime, two injection points, zero user JavaScript:

- `packages/animation-engine` now has two halves:
  - `src/index.ts` — browser-safe helpers (type-only imports): `collectAnimationConfigs` (walks
    the block tree → `{blockId: AnimationConfig}`), `hasAnimations`, `animationElementId`
    (mirrors the renderer's `yc-` + sanitised id), `buildAnimationTags` (config JSON script +
    defer-ordered vendor/runtime script tags; root-relative by default, absolute base for the
    builder iframe; `<`, `>`, `&` escaped against `</script>` breakout).
  - `runtime/animation-runtime.js` — plain-JS IIFE served verbatim (no build step). It reads
    `#yc-anim-config`, finds elements by the renderer's id scheme, and maps the 16 schema
    presets through a FIXED trusted table onto GSAP/ScrollTrigger: entrances via `gsap.from`
    (on-load immediate, on-scroll via ScrollTrigger `top X%` from `scrollStart`, `once` default
    true, `once:false` → reverse toggleActions), exits (`fade-out`/`zoom-out`), scrub-linked
    `parallax`/`scroll-progress`, `stagger` (children), `text-reveal` (idempotent word splitting
    via textContent only), `counter` (numeric count-up over text nodes), and `on-hover`
    interactions. Per-element records enable `destroy()`/`reinit()`/`sync()`/`replay(id)`;
    `data-yc-anim-init` marks prevent duplicate initialization; the whole init is wrapped so any
    failure `clearProps`es content back to visible.
- **Visibility contracts** (master prompt Phase 4): content is NEVER hidden by CSS — from-states
  are applied by GSAP at runtime only, so pages render fully with JavaScript disabled (verified:
  served HTML contains no inline `opacity:0`); `prefers-reduced-motion: reduce` skips ALL
  animation setup (verified in Chrome emulation); scripts are `defer`-ordered and injected only
  when the document actually contains animated blocks.
- **API**: `PublicRenderService.applyAnimationRuntime()` injects the tags before `</body>` in
  both `renderPage` (published snapshot — the stable ETag already covers config changes) and
  `renderPreview` (draft previews animate WYSIWYG). `public-routes.ts` serves the three
  platform-owned assets same-origin with content-hashed ETags + `Cache-Control: public,
  max-age=86400`: `/animation-runtime.js`, `/vendor/gsap.min.js`, `/vendor/ScrollTrigger.min.js`
  (resolved via `require.resolve` from node_modules; conditional GETs return 304).
- **Builder canvas**: the iframe srcdoc loads the same three scripts from the API origin
  (absolute URLs — the iframe inherits the dashboard origin); every paint syncs the config JSON
  from the store and calls `YCAnimations.sync()` (prunes records for replaced DOM, initialises
  new elements cheaply — no flicker on live edits). The inspector's Animation section gained
  "▶ Replay preview" (dispatches `yourcms:anim-replay` → canvas → `YCAnimations.replay(blockId)`)
  and "Remove".
- **Licensing**: `gsap@3.15.1` — package license field: *Standard "no charge" license*
  (gsap.com/standard-license); GSAP is 100% free including commercial use and all plugins
  (ScrollTrigger included) since the Webflow acquisition. Serving the minified vendor dists
  same-origin to end-user sites is ordinary use under that license; no redistribution of GSAP
  source as a competing library occurs. Recorded per the master prompt's licensing-verification
  requirement.

**Consequences.** Editor canvas and published pages animate identically (same runtime, same
renderer output). Adding a preset = one table entry in the runtime + one enum value in
shared-types/validation + inspector option — never user code. Remaining Phase 4 gaps (pinned /
horizontal-scroll sections, animation timeline UI, pause/reset controls, the animated showcase
theme) are tracked in KNOWN_ISSUES/CONTINUATION_PROMPT.

## ADR-020 — Reusable components: follow-latest-published linking with safe fallbacks

**Context.** Pages needed reusable block trees ("components") with two insertion modes
(independent copy vs linked reference), publication semantics that never leak draft data
publicly, cycle safety, usage tracking, and an editing experience that reuses the existing
builder rather than a second editor.

**Decision.**

- **Storage**: `reusable_components` extended (migration 1700000002000) with the ADR-018
  pattern — `draft` content in `blocks`, `publishedBlocks` snapshot, `draftVersion` /
  `publishedVersion` counters, `status` (draft|published|archived), category/tags — plus a
  bounded `reusable_component_revisions` table (newest 100 per component; snapshots on
  create/update/publish/restore).
- **Linking**: a new canonical block `component-ref` (38th registry block; palette metadata,
  strict schema `{componentId}`). Linked instances resolve at RENDER time, never store time.
- **Version semantics — follow-latest-published**: a linked instance always renders the
  component's current PUBLISHED content. Component draft edits are invisible publicly;
  publishing the component updates every linked instance on the next request. Version pinning
  was deliberately NOT implemented in v1 (revisions + restore cover rollback; pinning can be
  added via `componentVersion` prop later without migration).
- **Preview semantics — draft WYSIWYG**: tokened page previews (`renderPreview`) hydrate refs
  from component DRAFTS when present (published fallback), so authors see in-progress component
  work in context. Public output NEVER resolves drafts.
- **Safe fallbacks**: unresolved refs (missing, archived, cyclic, depth > 6) are DROPPED from
  public output and KEPT in the builder canvas/preview, where the registry renderer emits an
  actionable warning box. Page/component publish validates refs exist and are not archived
  (400 COMPONENT_REF_UNKNOWN / COMPONENT_REF_ARCHIVED); saves validate ref existence + reject
  cycles via graph DFS.
- **Hydration**: `ComponentsService.hydrate()` expands refs recursively with a visited-set and
  depth cap, assigning deterministic per-instance ids (`c<seq>-<sanitized>`) so two instances
  of one component never collide in the DOM; resolved `publishedVersion`s feed the page ETag
  (component publish invalidates cached pages — verified 304/invalidation in components-check).
  The builder canvas mirrors this client-side (`lib/editor/hydrate.ts`) using
  `GET /components/published-map`, with id→ref maps so clicks, hover, outlines, drop targets
  and the drag handle all operate on the underlying reference block.
- **Detach**: replaces a ref in place with a re-id'd copy of published (or draft) content —
  instant independence; usage tracking then stops counting it.
- **Usage & deletion**: usage is computed by scanning page drafts, active publications,
  header/footer documents (draft+published) and nested component refs. DELETE is refused with
  409 COMPONENT_IN_USE + the usage list while referenced; ARCHIVE is the safe retire path.
- **Permissions**: components reuse the page permission family — read `page:read`, create/
  update/archive/delete `page:write`, publish `page:publish` (editor role gets drafts, not
  publishing — verified 403 in components-check). No new permission slugs, no RBAC migration.
- **UI**: one editing system — the existing builder gained a `component` scope
  (`/builder/component/[componentId]`); the left panel gained a Components tab (Linked/Copy
  insert modes, previews); the inspector gained a Linked-component panel (Detach / Edit) and a
  "Save as comp." action for any selected block; a library page manages status, usage,
  publish/archive/delete.

**Consequences.** Public sites can never render unpublished component data; component edits
propagate to linked instances only on publish (documented + tested); independent copies are
fully decoupled (tested: component v3 publish left the detached instance at v1). Nested
component-in-component refs are supported with cycle/depth guards.

## ADR-021 — Forms: published-snapshot versioning with a hardened public submit endpoint

**Context.** The schema already carried `forms` (publicKey, settings, isActive, retentionDays,
submissionCount), `form_fields` (normalized) and `form_submissions`. The master prompt requires
draft/publish forms, a visual field builder, server-trusted public submissions with spam
controls, a submissions dashboard with CSV export, templates, and notifications — without a
second content model or user-authored JavaScript.

**Decision.**

- **Versioning**: `forms` adopts the ADR-018/020 pattern — JSON `fields` draft beside a
  `publishedFields` snapshot, independent `draftVersion`/`publishedVersion` counters,
  `status` lifecycle (draft|published|archived), and bounded `form_revisions` (100/form,
  snapshots on create/update/publish/restore). The legacy normalized `form_fields` table is
  superseded by the JSON payload and retained unused (backfilled defensively by the
  migration). Public submissions resolve ONLY `publishedFields` — drafts can never leak.
- **Permissions**: admin routes reuse the catalog's `form:read`/`form:write`; **publishing
  requires `page:publish`** (consistent with components — the editor role drafts but cannot
  publish). The public submit endpoint is unauthenticated by design (visitors submit from
  published sites); its protections are the unguessable per-form `publicKey`, rate limiting,
  honeypot, and server-side validation.
- **Submission security** (layered, in order): published-only resolution (404 otherwise —
  existence never leaks) → per-(form, IP) in-memory rate limit (10/min, 429 + Retry-After;
  Redis version deferred to the performance phase) → 10 KB payload cap → validation against
  published definitions only (required, type formats, ranges, option membership, length
  bounds) → **named pattern allow-list only** (alphanumeric/numeric/postal/phone — custom
  user regex is rejected at save time: "safe execution characteristics") → unknown keys
  stripped → sanitized, capped values → IP stored only as salted sha256 → honeypot trips
  store the row as spam while still answering success (bots learn nothing) → consent fields
  record `__consentAt`.
- **Redirects**: `settings.redirectUrl` must be a relative path (`^\/(?!\/)`) — validated at
  save AND re-checked client-side; absolute/javascript URLs are rejected (open-redirect and
  phishing prevention).
- **No-JS progressive enhancement**: the rendered form is a real `<form method="post">` with a
  root-relative action; the trusted `/form-runtime.js` (platform-owned IIFE, content-hashed
  ETag, same serving pattern as the animation runtime) upgrades it to fetch/JSON with inline
  success and per-field errors. Without JS the native urlencoded POST still works: 303 to the
  safe redirect or a minimal thank-you page.
- **Honeypot is server-managed**: the field name is generated at creation (`yc_hp_<rand>`) and
  stored in settings; client-supplied values are ignored.
- **Rendering**: `PublicRenderService` passes the site's published-form map as renderer
  context (`forms`); the page ETag incorporates referenced forms' `publishedVersion` AND
  disabled/key state, so publishing or archiving a form invalidates cached pages. Builder
  canvas and tokened previews pass `publicKey: null` entries (preview mode — the runtime shows
  a "Preview only" notice and never submits real data). Builder mode is signalled by the
  presence of `formNames` in context: unresolved refs render an actionable dashed placeholder
  in the editor while public output renders nothing (no leak). Archived forms with published
  snapshots render a static "no longer accepting submissions" notice.
- **Notifications** use the existing `MailService` local dev adapter (stores messages; never
  claims external delivery) behind an explicit opt-in toggle.
- **CSV export** guards spreadsheet formula injection (=, +, -, @, TAB, CR prefixes are
  apostrophe-escaped) with RFC4180 quoting; private columns (IP hash, honeypot, UA) excluded.
- **UI**: forms list page (templates: 8 starter forms), three-tab editor (Fields with
  drag-reorder + property panel / Settings / Submissions with detail modal, bulk actions,
  CSV), preview + revisions via the shared drawer, and a dedicated Form-picker inspector
  control for the Form block's `formId` prop.

**Consequences.** One content model (JSON field definitions validated by the same strict
pipeline style as blocks), one editing surface per concern, public output that is safe by
construction, and editor/preview surfaces that can never create real submissions. Version
pinning, retention purge jobs, and Redis-backed rate limiting are documented follow-ups
(KNOWN_ISSUES / FORM_BUILDER.md limitations).

## ADR-022 — Dynamic collections: entry snapshot versioning behind reserved /c/ routes

**Context.** The initial schema already carried `collections`, `collection_fields` and
`collection_entries` (plus `pages.isDynamic`/`collectionId` hints), and the registry had
`collection-list`/`collection-entry` blocks rendering empty shells. The master prompt
requires schema-managed content types with drafts/published entries, public dynamic routes,
renderer data injection, builder bindings and a dashboard — without a second content model
or leaking unpublished data.

**Decision.**

- **Entry versioning**: `collection_entries` follows the ADR-018/020/021 pattern — working
  draft `data` beside a `publishedData` snapshot with independent `publishedVersion`, plus
  `version` (@VersionColumn) optimistic locking and a bounded `collection_entry_revisions`
  table (100/entry; snapshots on create/update/publish/restore). Public routes and render
  blocks resolve `publishedData` ONLY; restore rewrites the draft, never the snapshot.
- **Schema is live, entries are versioned**: fields/settings edit immediately (guarded by
  `collections.schemaVersion` optimistic locking), because entries reference fields by key and
  a schema draft/publish split would need entry-migration semantics we don't have yet.
  Renamed/removed fields orphan their data keys (kept in JSON, ignored at render) — warned in
  the UI. Documented as a follow-up candidate.
- **Slug policy**: auto-generated from `slugField` → `titleField` → first text field, with
  collision suffixes; soft-deleted rows still occupy slugs (DB unique index). Slug immutable
  once published (400 SLUG_LOCKED) — public URLs must not shift under published links.
- **URL scheme — reserved `/c/` prefix**: `/c/:collectionSlug[/:entrySlug]` (host-resolved,
  registered before the page wildcard) + `/s/:siteSlug/c/…` for dev. Chosen over the initial
  schema's `routeBase` idea (e.g. `/post/…`) because root prefixes cannot collide with page
  slugs; pages now reject `/c/` slugs (400 RESERVED_SLUG). `hasRoutes` gates serving;
  `routeBase` is retained but unused.
- **Generated templates**: listing = section(heading + description + collection-list block);
  detail = section(collection-entry block) with the request-bound entry in renderer context.
  Generated on the fly (never persisted/validated as page content) and rendered through the
  SAME pipeline as pages — tokens, header/footer slots, component hydration, form runtime —
  with a stable ETag over entry states, so any entry publish/archive/delete invalidates
  caches (304s verified).
- **Renderer contract**: `collections` (render map), `currentEntry` (detail routes) and
  `collectionNames` (builder-mode signal) join RenderContext. Unresolved collection refs
  render NOTHING publicly (no leak) and actionable dashed placeholders in the builder canvas.
  `collection-entry` on ordinary pages renders nothing publicly — it exists for detail routes.
  Entry presentation (title/excerpt/cover/body) resolves through settings mappers with
  graceful fallbacks; reference fields link only to published, route-enabled target entries.
- **Validation posture** (mirrors forms): strict server-side field/type validation on save
  and publish, unknown data keys stripped, named constraints only, per-field error lists for
  the UI; publishing re-validates against the CURRENT schema.
- **Permissions**: `collection:read`/`collection:write` for management; entry publishing
  requires `page:publish` (consistent with components/forms — editors draft, owners publish).

**Consequences.** One content model (canonical blocks + published-snapshot entries), public
output that is safe by construction, builder previews that are WYSIWYG for published entries,
and deterministic cache invalidation. Follow-ups tracked in COLLECTIONS.md limitations
(schema publish flow, public pagination, per-entry SEO, retention).
