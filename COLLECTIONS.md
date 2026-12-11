# COLLECTIONS.md — Module documentation

_Implemented and verified: session 4 (2026-12-10). Semantics rationale: ADR-022. Complements
REUSABLE_COMPONENTS.md (ADR-020), SECTION_LIBRARY.md and FORM_BUILDER.md (ADR-021)._

Dynamic collections are site-owned structured content types (blog posts, products, team
members, events…) with schema-managed fields, draft/published entry versioning, public
dynamic routes (`/c/…`), and renderer blocks (`collection-list`, `collection-entry`) that
resolve **published entries only**.

## Database

**`collections`** — id, siteId, slug (unique per site), name, description, `settings` JSON,
`hasRoutes`, `routeBase`, **`schemaVersion`** (optimistic lock for schema edits), timestamps.

**`collection_fields`** — normalized field rows (retained from the initial schema and now
actively used): collectionId, fieldKey, type, label, required, options JSON, sortOrder,
referenceCollectionId. The field schema is edited live (no draft/published schema split —
see Limitations); `schemaVersion` guards concurrent edits.

**`collection_entries`** — id, siteId, collectionId, slug (unique per collection), `data`
JSON (working draft), **`publishedData`** JSON (published snapshot), status
(draft|published|archived), publishedAt, **publishedVersion**, sortOrder, `version`
(@VersionColumn — optimistic lock), createdBy/UpdatedByUserId, timestamps, deletedAt
(soft delete).

**`collection_entry_revisions`** (migration 1700000004000) — bounded history (newest 100 per
entry): entryId, revisionNumber, content `{data, slug}`, label, changeKind
(create|update|publish|restore), createdByUserId, createdAt.

### Field types (9)

`text`, `textarea`, `number`, `boolean`, `date`, `select`, `image`, `url`, `reference`.

- `fieldKey`: `^[a-z][a-z0-9_]{1,63}$`, unique per collection, max 60 fields.
- `select`: 1–50 options `{label, value}`, unique values.
- `reference`: `referenceCollectionId` must exist on the same site; self-reference rejected.
- Renaming/removing a field does NOT rewrite entry data — orphaned keys are kept in JSON and
  ignored at render (documented trade-off; the schema UI warns).

### Settings (`collections.settings`)

`titleField`, `slugField`, `excerptField`, `imageField`, `bodyField` (field-key mappers —
validated against existing fields on update; create-time validation is shape-only because
fields are added after creation), `listLayout` (cards|list|masonry|rows), `listPageSize`
(1–48), `listColumns` (1–4), `listOrderBy` (published-desc|published-asc|title-asc|manual).
Stale references degrade gracefully at render time (presentation fallback chain).

## Entry semantics

- **Draft vs published**: edits write `data`; publishing snapshots `publishedData` and bumps
  `publishedVersion`. Public routes/render blocks resolve `publishedData` ONLY — draft edits
  never leak (verified by isolation checks).
- **Slug**: auto-generated at creation from `slugField` → `titleField` → first text/textarea
  field → `"entry"`; collisions get `-2`, `-3`… suffixes (soft-deleted rows still occupy
  their slug — the DB unique index covers them). Explicit slug accepted at creation. The slug
  is **immutable once published** (400 SLUG_LOCKED) so public URLs stay stable.
- **Validation** (server-side, against the current schema): required fields (booleans must be
  true), per-type rules — number finite, date `YYYY-MM-DD`, select option membership, image
  media-UUID or http(s) URL, url http(s) or relative, text caps (2000 / textarea 20000).
  Unknown keys are stripped. Failures → 400 ENTRY_VALIDATION_FAILED with per-field errors.
- **Locking**: updates/publishes carry `expectedVersion` → 409 VERSION_CONFLICT.
- **Revisions**: snapshots on create/update/publish/restore; restore rewrites the draft only
  (re-validate against current schema; published snapshot untouched).
- **Lifecycle**: archive removes from public (404); unarchive restores published state when a
  snapshot exists. Delete is soft (deletedAt) → 404 everywhere.

## API

Admin (`/api/v1`, SiteContext + permissions): **`collection:read`** for reads,
**`collection:write`** for mutations, **`page:publish`** for entry publishing (consistent
with components/forms — editors draft but cannot publish).

| Route | Notes |
|---|---|
| `GET/POST /sites/:siteId/collections` | list (search, counts) / create |
| `GET /sites/:siteId/collections/render-map` | render map (declared before `:collectionId`) |
| `GET/PATCH/DELETE /sites/:siteId/collections/:collectionId` | detail / update / delete (cascades fields, entries, revisions) |
| `PUT .../fields` | bulk schema replace (`expectedSchemaVersion` → 409) |
| `GET/POST .../entries` (+`/entries/:entryId` GET/PATCH/DELETE) | list (status/search/page) / create / detail / update / soft-delete |
| `POST .../entries/:entryId/publish` · `/archive` · `/unarchive` | lifecycle |
| `GET .../entries/:entryId/revisions[/:revisionId]` · `POST .../restore` | history + restore |

Public (root-level, `public-routes.ts`, before the page wildcard):

| Route | Purpose |
|---|---|
| `/c/:collectionSlug` · `/c/:collectionSlug/:entrySlug` | host-resolved dynamic routes (custom domains / subdomains) |
| `/s/:siteSlug/c/:collectionSlug[/:entrySlug]` | same, path-resolved for local development |

Gated by `hasRoutes`; unknown collection/entry/draft/archived → 404 (JSON via the exception
filter). Rendered through the SAME pipeline as pages (tokens, header/footer slots, component
hydration, form runtime) with a stable ETag over
`coll|collectionId|entryStates|docVersions|componentMax|formState` — publishing, archiving or
deleting an entry invalidates cached listing/detail pages (304 behavior verified).

## Rendering

- **`collection-list` block** (props: collectionId, layout, pageSize, columns, showImage,
  showExcerpt, showDate, filterField/filterValue, orderBy, pagination, emptyMessage): renders
  published entry cards/list/masonry/rows with cover images (media resolver or http URLs),
  titles linking to `/c/<collection>/<entry>`, excerpts, dates; filtering, ordering
  (deterministic slug tiebreaks) and pageSize slicing. Unresolved collectionId: builder
  canvas shows an actionable dashed placeholder (builder mode = `collectionNames` present in
  context); **public output renders nothing** (no leak).
- **`collection-entry` block** (props: showImage, showMeta, showBody, align): renders the
  request-bound entry on detail routes — back link, h1 title, meta time, cover, excerpt lead
  (only when an excerptField is designated), bodyField paragraphs (`\n\n` split), and a
  definition list of remaining scalar fields (select → option label, boolean → Yes/No, url →
  link, reference → target-entry link when the target is route-enabled and published, image
  fields skipped — cover already shown). On ordinary pages (no bound entry) it renders
  nothing publicly / a placeholder in the builder.
- `DYNAMIC_BLOCKS` marker set retained in the registry.
- **Sitemap**: listing + entry URLs for route-enabled collections with ≥1 published entry.

## Dashboard UI

- **List page** (`/sites/:id/collections`): search; cards with entry/published counts,
  routes badge, schemaVersion, public-listing link; creation modal (name → auto slug preview,
  description, routes toggle); delete confirmation warns about the cascade.
- **Editor** (`/sites/:id/collections/:id`), three tabs:
  - **Entries** — status filter, data search, pagination; table with resolved titles
    (titleField chain), slug, status badges (Published / Draft changes / Draft / Archived);
    row actions: edit modal, publish/republish, archive/unarchive, history (RevisionsDrawer),
    delete. Entry modal: dynamic controls per field type (incl. MediaPicker for image and a
    target-collection select for references with a published-only link hint), URL slug column
    (auto-generate hint; locked once published), sort order, per-field server validation
    errors, 409 → reload prompt.
  - **Schema** — reorderable field cards (↑/↓), inline editors (label, key with pattern
    feedback, type, required, options editor, reference target), add/remove, dirty badge,
    schemaVersion-locked bulk save, orphaned-data warning.
  - **Settings** — details (name, description, routes toggle) and presentation (five field
    mappers, list layout/order/page size/columns), both schemaVersion-aware.
- **Builder** — Collection picker control for `collection` props (published counts, hints);
  canvas hydrates `collections` + `collectionNames` from the render-map so bound
  collection-list blocks preview real published entry cards (WYSIWYG of public output).
- **Shell** — Collections sidebar entry + ⌘K action.

## Tests

- `scripts/forms-check.mjs` sibling: `scripts/collections-check.mjs` (`pnpm
  collections:check`) — **117/117**: CRUD + validation matrices, locking (entries + schema),
  slug rules, publish isolation, revisions/restore, archive/delete, render-map, public
  routes (listing/detail/404s/empty/routes-gate/ETag/304/sitemap), page-embedded blocks
  (cards, filter, order, pageSize, unresolved silence, page ETag tracking), permissions
  (editor 403 publish, cross-tenant 404), reserved `/c/` slug guard, delete cascade.
- `verify-collections.mjs` browser pass — **27/27**: list page + nav, creation modal + auto
  slug, schema build/save, settings + routes, entry create/publish via modal, revision
  history, public listing + detail, builder insert + picker + canvas hydration, page save,
  zero page errors. Screenshots `docs/screenshots/session-4/20..26`.
- Reserved-slug guard: pages reject slugs under `/c/` (400 RESERVED_SLUG) — collection
  routes register before the page catch-all.

## Limitations / follow-ups

- **Schema is live-edited** (no draft/published schema split): field/settings changes apply
  immediately to editors AND public rendering of embedded blocks; entry snapshots are
  unaffected. A schema preview/publish flow is a possible follow-up.
- **No public pagination UI**: listings render the first `pageSize` entries (collection
  settings or block prop); `?page=` wiring and numbered/load-more modes are future work
  (the block props exist; the renderer honors pageSize/orderBy/filter only).
- No per-entry SEO overrides (detail pages use title/excerpt from settings mappers).
- Reference resolution is by entry id or slug within published target entries.
- Entry search is a `CAST(data AS CHAR) LIKE` scan (fine at current scale; index/FTS later).
- No retention/purge policy for collections (forms have retentionDays metadata; collections
  don't yet).
- `routeBase` is retained from the initial schema but unused by the `/c/` scheme (friendly
  per-collection prefixes would need collision guards against page slugs).
