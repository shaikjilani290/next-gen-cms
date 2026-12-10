# SECTION_LIBRARY.md — Module documentation

_Implemented and verified: session 4 (2026-12-10). Complements REUSABLE_COMPONENTS.md (ADR-020)._

The section library is a **platform catalog of pre-designed, editable block trees** that the
builder inserts as independent copies — starting points for page authors, distinct from
site-owned reusable components (which support linked instances).

## Catalog

- Location: `sections/<category>/<id>.json` at the repo root (pure JSON; loading executes no
  code, same policy as `themes/`).
- **31 sections across 7 categories**: hero (5), about (4), services (4), portfolio (3),
  marketing (6), contact (3), navigation (6 — header/footer variants for the slot builders).
- File shape: `{id, name, category, description, tags[], blocks[]}` — `blocks` are canonical
  `ContentBlock[]` with unique, pattern-conforming ids.
- **17 sections carry `animation` configs** (text-reveal heroes, staggered grids, counter
  stats, parallax/scrub bands, hover CTAs) — every animation is runtime-verified content,
  editable like any block property (ADR-019 pipeline applies unchanged once inserted).
- **Media-free by design**: no remote or tenant-specific asset references (product rule:
  no broken placeholders). Image-shaped slots use gradient cards; authors swap in real media
  from the library after inserting.
- Copy voice is neutral ("Your Company", example.com contacts) — sections are scaffolding,
  not branding.

## Validation (load-time, non-fatal)

`SectionCatalog` (apps/api/src/sections/section-catalog.ts) scans the directory once at boot
(upward search, mirroring ThemeCatalog) and validates every file:

1. metadata shape (id matches filename + `^[a-z0-9][a-z0-9-]{2,63}$`, name 2–160,
   description ≤ 320, tags ≤ 12 × 30 chars, non-empty blocks);
2. the **strict canonical content pipeline** (`validatePageContent` with the live registry —
   unknown types, bad props, bad enums, id collisions all rejected);
3. broken files are logged and skipped, never fatal.

`scripts/sections-check.mjs` (`pnpm sections:check`, **22/22**) re-runs the offline validation
plus: no external `http(s)` URLs anywhere in section props; API list/detail/404/401; and an
end-to-end insert → publish → public-render round trip.

## API (platform catalog — JWT only, mirrors the theme gallery)

| Method + path | Purpose |
|---|---|
| `GET /api/v1/sections` | list: `{items: SectionSummary[], categories: string[]}` — metadata only (no block payloads) |
| `GET /api/v1/sections/:sectionId` | detail: summary + full validated `blocks` tree; unknown id → 404 SECTION_NOT_FOUND |

No site context, no mutations — sections are platform content; site-owned reuse happens
through components (ADR-020) or plain page content after insertion.

## Builder integration

- Left panel **Sections tab** (4 tabs: Blocks | Sections | Comps | Layers): search box,
  category filter, rows with name/category badge/description/block count.
- **Row click inserts an independent copy** at the current selection (inside a selected
  container, after a selected block, or at root end — the shared `insertionTarget()` helper):
  blocks are re-id'd client-side (`store.insertCopy`), fully editable, and decoupled from the
  catalog (catalog updates never rewrite inserted content).
- **Preview** button per row → `ComponentPreviewModal` (canonical renderer + site tokens +
  media map, desktop/mobile toggle) — the same preview component the library page and
  Components tab use.
- The tab states the semantics inline ("Inserted as editable copies").

## Authoring new sections

1. Add `sections/<category>/<id>.json` (id = filename, kebab-case).
2. Keep block ids unique within the file; run `pnpm sections:check` offline validation before
   committing (it fails on any schema/enum/id/external-URL violation).
3. Restart the API (catalog loads at boot).

## Known limitations

- No dedicated dashboard browsing page (the builder tab is the insertion surface; a marketplace
  UI is Phase 9 scope, tracked separately).
- Sections are English-voice scaffolding; localization not implemented.
- No section-level analytics/usage tracking (platform catalog — insertion counts would need
  site-scoped telemetry).