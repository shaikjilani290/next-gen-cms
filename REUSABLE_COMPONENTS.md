# REUSABLE_COMPONENTS.md — Module documentation

_Implemented and verified: session 4 (2026-12-10). Semantics rationale: ADR-020._

Reusable components are site-owned block trees that pages insert either as **independent
copies** or as **linked references** (`component-ref` blocks). Linked instances render the
component's latest **published** content; drafts never reach the public site.

## Database

**`reusable_components`** (extended by migration `1700000002000-ReusableComponents`):

| Column | Notes |
|---|---|
| `id`, `siteId` | site-scoped ownership |
| `name`, `description` | 2–160 chars, optional description |
| `category`, `tags` | library grouping; tags ≤ 12 × 30 chars |
| `blocks` | working DRAFT tree |
| `publishedBlocks` | published snapshot (null until first publish) |
| `status` | `draft` \| `published` \| `archived` |
| `draftVersion`, `publishedVersion` | independent counters (optimistic locking on drafts) |
| `publishedAt`, `createdByUserId`, `updatedByUserId`, `createdAt`, `updatedAt` | lifecycle metadata |

**`reusable_component_revisions`**: bounded history (newest **100** per component), snapshots on
create/update/publish/restore with `changeKind` + `label`.

## API endpoints (all under `/api/v1`, tenant-guarded)

| Method + path | Permission | Purpose |
|---|---|---|
| `GET /sites/:siteId/components` | `page:read` | list (search/category/status/page/pageSize) + usageCount per item |
| `POST /sites/:siteId/components` | `page:write` | create draft (strict block validation, ref-existence, cycle check) |
| `GET /sites/:siteId/components/published-map` | `page:read` | `{id: {name, category, blocks, publishedVersion}}` — builder canvas hydration |
| `GET /sites/:siteId/components/:componentId` | `page:read` | detail: draft + published + versions + usage list |
| `PATCH /sites/:siteId/components/:componentId` | `page:write` | update metadata/draft (`expectedVersion` → 409 VERSION_CONFLICT) |
| `POST .../publish` | `page:publish` | publish draft (refs must exist + not be archived → 400) |
| `POST .../archive` / `.../unarchive` | `page:write` | lifecycle (archived refs fall back safely in public output) |
| `DELETE .../` | `page:write` | hard delete — **409 COMPONENT_IN_USE** while referenced (usage list in details) |
| `GET .../usage` | `page:read` | referencing pages (draft/published), documents, components |
| `GET/POST .../revisions[/:revisionId[/restore]]` | read / `page:write` | history (content omitted in list) + restore into draft |

Public rendering resolves components internally (`ComponentsService.hydrate`) — there is no
public component endpoint; published page output embeds resolved content.

## Frontend routes & surfaces

- `/sites/:siteId/components` — library page: grid/list views, search, category + status
  filters, create (seed heading → opens builder), preview modal (canonical renderer + site
  tokens + media map, desktop/mobile), publish, archive/unarchive, delete with usage-aware
  error toast.
- `/sites/:siteId/builder/component/:componentId` — component builder scope (same canvas,
  inspector, autosave, conflict modal, revision drawer as pages; toolbar shows
  Published/Draft/Archived badge; Preview hidden — the canvas is the preview).
- Builder left panel **Components tab**: search, **Linked/Copy** insert-mode toggle, click to
  insert at the selection (after / inside container / root end), per-item preview + edit.
- Inspector: **Linked component panel** on `component-ref` selection (name, resolves-to
  published version, **Detach instance**, **Edit component**, unpublished/missing warning);
  **Save as comp.** action for any selected non-ref block (name/description/category/tags
  modal → POST → toast + library refresh event).
- Canvas: refs render hydrated published content with per-instance ids; clicking an instance
  selects the underlying ref; outlines/handles/drop-targets resolve through id maps; unresolved
  refs show the renderer's warning box in-editor.
- Shell: sidebar **Components** entry + ⌘K palette action.

## Publication behavior (verified by tests)

1. Draft component content **never** appears publicly (page with a draft-only ref publishes
   fine; output drops the ref).
2. Publishing the component updates **all** linked instances on the next request (follow-latest).
3. Page ETag includes the max resolved `publishedVersion` → component publish invalidates
   cached pages (304 behavior verified).
4. Tokened previews resolve **draft** component content (WYSIWYG), `noindex` preserved.
5. Detached copies are immutable w.r.t. later component publishes (independence verified).
6. Archiving a component makes existing public instances fall back safely (content dropped);
   publishing a page that references archived/unknown components is rejected 400.

## Validation & safety

- Every saved draft/published tree passes `validatePageContent` (strict registry schemas,
  limits: depth ≤ 12, ≤ 2000 blocks, ≤ 512 KB).
- Ref existence checked on save (400 COMPONENT_REF_UNKNOWN) and publish (also blocks archived).
- Cycles rejected on save/publish via component-graph DFS (400 COMPONENT_CYCLE); runtime
  hydration additionally guards with a visited-set + depth cap (6).
- Cross-tenant access denied (SiteContextGuard → 404); editors cannot publish (403).
- Audit log entries: component.created / updated / published / archived / unarchive / deleted /
  revision_restored.

## Tests

- `scripts/components-check.mjs` (`pnpm components:check`) — **54/54**: lifecycle, validation,
  cycles, locking, revisions, usage/delete guard, detach independence, double-instance unique
  DOM ids, ETag invalidation + 304, archive fallback, publish guards, cross-tenant, permissions.
- `~/.yourcms-dev/e2e/verify-components.mjs` — **21/21** browser checks: library page, create →
  builder, edit/save/publish, save-as-component, Components-tab insert, canvas hydration,
  linked panel, detach, copy duplication, public follow-latest, draft isolation. Screenshots
  `docs/screenshots/session-4/01..10`.

## Known limitations

- **No version pinning** — instances follow the latest published version by design (ADR-020);
  pinning would need a `componentVersion` prop + revision-addressable resolution.
- **No instance-level overrides** ("controlled overrides where supported" from the master
  prompt) — detached copies are the override mechanism.
- Components are **site-scoped**; cross-site/org sharing not implemented.
- Usage scanning is a full content walk per list/usage call — Redis caching lands with the
  performance phase (KI-12).
- Layer rows show the generic "Component reference" label (the canvas overlay shows the real
  component name); multi-select and context menus remain builder debt (DE items).