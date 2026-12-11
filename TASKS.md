# YourCMS — Implementation Task Checklist

Statuses: `COMPLETE` implemented and verified · `PARTIAL` implemented but incomplete/unverified · `BLOCKED` needs unavailable dependency/config · `NOT STARTED`

> Legend for verification evidence: unit test ✓, integration test ✓, E2E ✓, manual build ✓, browser ✓ (puppeteer + screenshots in `docs/screenshots/`).

## Phase 0 — Preparation
| # | Task | Status |
|---|---|---|
| 0.1 | Inspect repository | COMPLETE |
| 0.2 | Tooling (Node, pnpm 10.34.5, MySQL @3308, Redis @6379, git) — re-provisioned on macOS 12.7 Intel: MySQL 8.0.31 + Redis 7.2.7 under `~/.yourcms-dev` | COMPLETE ✓ |
| 0.3 | ARCHITECTURE.md / DECISIONS.md / PROGRESS.md | COMPLETE |

## Phase 1 — Foundation
| # | Task | Status |
|---|---|---|
| 1.1 | pnpm workspace + Turborepo + shared tsconfig | COMPLETE ✓ |
| 1.2 | `packages/config` | COMPLETE ✓ |
| 1.3 | `packages/shared-types` | COMPLETE ✓ |
| 1.4 | `packages/validation` (content/style/animation/theme/plugin schemas; limits: depth 12, 2000 blocks, 512 KB) | COMPLETE ✓ |
| 1.5 | MySQL schema + migration `InitialSchema1700000000000` (55 tables) — applied on this machine | COMPLETE ✓ |
| 1.6 | Auth: register/login/refresh rotation/logout/me/switch-org/sessions/password/email-verify | COMPLETE ✓ (browser ✓) |
| 1.7 | RBAC: 5 roles, 25 permissions, guards | COMPLETE ✓ |
| 1.8 | Multi-tenancy: orgs, members, site context guard | COMPLETE ✓ (cross-tenant 403/404 in e2e-flow ✓) |
| 1.9 | API bootstrap: helmet, CORS, rate limit, swagger `/api/docs`, health, request ids | COMPLETE ✓ |

## Phase 2 — CMS Core
| # | Task | Status |
|---|---|---|
| 2.1 | Sites CRUD + archive; duplication/export/import | PARTIAL (CRUD+domains+settings ✓; duplication/export not implemented) |
| 2.2 | Pages CRUD + revisions (bounded 100) + snapshots | COMPLETE ✓ (api-check 18/18) |
| 2.3 | JSON content validation pipeline (real registry) | COMPLETE ✓ |
| 2.4 | Draft/publish into immutable `page_publications`; scheduled publish | COMPLETE ✓ (publish persistence bug fixed this session) |
| 2.5 | Public routing (host/subdomain/`/s/slug`) + published renderer | COMPLETE ✓ (public-check 17/17; now serves publication snapshots, not drafts) |

## Phase 3 — Visual Builder
| # | Task | Status |
|---|---|---|
| 3.1 | Block registry package (37 blocks, schemas, defaults, prop-control metadata) + `GET /blocks/palette` | COMPLETE ✓ |
| 3.2 | Renderer package (semantic SSR HTML; editor canvas reuses the exact same `renderBlocks`) | COMPLETE ✓ (renderer-check 60/60) |
| 3.3 | Drag & drop canvas + layers tree (native HTML5 DnD; dnd-kit not used — see ADR-016) | COMPLETE ✓ (browser ✓: add via palette, move, reorder in layers) |
| 3.4 | Property inspector (schema-driven: all field types, style sections, responsive overrides, animation, lock) | COMPLETE ✓ |
| 3.5 | Undo/redo (coalesced), autosave (2s debounce), copy/paste/duplicate, inline text editing (dblclick) | COMPLETE ✓ (browser ✓: add 10→11, undo 11→10) |
| 3.6 | Preview links, revision history & restore, unsaved-change guard, 409 conflict modal (reload vs keep-mine) | COMPLETE ✓ |

## Phase 4 — Theme Engine
| # | Task | Status |
|---|---|---|
| 4.1 | Theme package validation/install/activate/versioning; export/duplicate | PARTIAL (catalog+install+preview+reset-slots ✓ theme-check 11/11; export/duplicate not implemented) |
| 4.2 | Transactional activation + automatic missing-page creation (never overwrites edited pages) | COMPLETE ✓ |
| 4.3 | 6 original default themes | PARTIAL (2 bundled: `atlas` SaaS + `aurora` animated agency showcase — agency-theme-check 39/39, verify-aurora 14/14; 4+ more distinct themes outstanding) |
| 4.4 | Header/Footer builders | COMPLETE ✓ (session 3: scope-generalized builder at `/builder/header` + `/builder/footer`, draft/publish isolation, revisions; browser-verified 24/24) |

## Phase 5 — Design System
| # | Task | Status |
|---|---|---|
| 5.1 | Design tokens → CSS variables (`tokensToCss`); global styles editor UI | COMPLETE ✓ (session 3: `/sites/:id/styles` editor with all 7 token groups, per-token reset, import/export, live iframe preview, draft/publish isolation, revision history) |
| 5.2 | Responsive style generation (tablet/mobile overrides + hideOn in inspector; renderer media queries) | PARTIAL (per-block overrides ✓; custom canvas widths not implemented) |
| 5.3 | Reusable components (saved sections) | COMPLETE ✓ (session 4: components API + builder scope + Components tab + library page + linked/copy insertion + detach + usage tracking + revisions — ADR-020, REUSABLE_COMPONENTS.md; components-check 54/54 + browser 21/21) |
| 5.5 | Professional section library | COMPLETE ✓ (session 4: 31 media-free sections across 7 categories, 17 animated; boot-scan catalog with strict validation; GET /sections(+detail); builder Sections tab with copy-insertion + preview modal; SECTION_LIBRARY.md; sections-check 22/22 + browser 10/10) |
| 5.4 | Dashboard UI (all listed screens) | PARTIAL (session 3 added header/footer builders + global styles; still missing layouts/menus/seo/publishing/team/billing screens) |

## Phase 6 — Animation Engine
| # | Task | Status |
|---|---|---|
| 6.1 | Declarative animation presets + validation + builder config UI | COMPLETE ✓ (session 3: `animation-engine` implemented — trusted 16-preset table in the served runtime IIFE, config JSON injection into published+preview pages, builder canvas plays animations live with sync/reinit/replay controls; schema validation at save; ADR-019) |
| 6.2 | GSAP/ScrollTrigger runtime, reduced-motion, cleanup, no user JS | COMPLETE ✓ (ScrollTrigger vendor served + registered; reduced-motion skips all setup — browser-verified via emulation; destroy/sync/reinit cleanup, no duplicate init, failure-safe clearProps; animation-check 36/36 + verify-animations 25/25) |

## Phase 7 — Extended CMS
| # | Task | Status |
|---|---|---|
| 7.1 | Media library (upload, folders, quota, alt, raw stream, public `/media` serving) | COMPLETE ✓ (media-check 15/15 + browser ✓) |
| 7.2 | Collections & entries + dynamic routes + binding selector | COMPLETE ✓ (session 4: versioned collections (ADR-022) + 9 field types + entries draft/published + revisions + reserved /c/ dynamic routes + renderer injection + builder Collection picker + dashboard list/editor; collections-check 117/117 + browser 27/27; COLLECTIONS.md) |
| 7.3 | Forms, submissions, CSV export, spam protection | COMPLETE ✓ (session 4: versioned forms (ADR-021) + 13-type field builder + 8 templates + submissions dashboard (filters/detail/status/bulk/CSV formula-guard) + hardened public submit (rate limit, honeypot, server-side validation, no-JS fallback) + trusted /form-runtime.js + builder Form picker; forms-check 96/96 + browser 24/24; FORM_BUILDER.md) |

## Phase 8 — HTML Importer
| # | Task | Status |
|---|---|---|
| 8.1 | Secure ZIP pipeline | NOT STARTED (`packages/html-importer` stub; `import_jobs` table exists) |
| 8.2 | HTML→JSON conversion + compatibility report | NOT STARTED |
| 8.3 | Import job processing | NOT STARTED |

## Phase 9 — Plugin Engine
| # | Task | Status |
|---|---|---|
| 9.1 | Plugin SDK manifest validation + lifecycle | NOT STARTED (`packages/plugin-sdk` stub; plugin tables exist) |
| 9.2 | 8 built-in plugins | NOT STARTED |

## Phase 10 — Production Readiness
| # | Task | Status |
|---|---|---|
| 10.1 | SEO (metadata ✓ renderer; sitemap.xml ✓ session 3 — published/indexable only, dev + host routes; redirect manager API ✗; audit UI ✗) | PARTIAL |
| 10.2 | Security hardening (tenant isolation ✓, traversal ✓, XSS-safe renderer ✓, preview tokens ✓, cross-tenant document 404s ✓ session 3; full negative-test sweep + CSP review pending) | PARTIAL |
| 10.3 | Performance (stable ETag + real 304 conditional requests ✓ session 3; Redis cache/BullMQ still unwired; no large-document profiling yet) | PARTIAL |
| 10.4 | Tests (8 check suites ✓ 242 automated + 66 browser; jest unit specs partially present; Playwright suite ✗) | PARTIAL |

## Phase 11 — SaaS
| # | Task | Status |
|---|---|---|
| 11.1 | Plans/subscriptions/quotas/billing adapter (4 plans seeded; platform module exists; no billing UI/enforcement endpoints verified) | PARTIAL |
| 11.2 | Domains (add/remove/verify status ✓ API + settings UI ✓; DNS verification flow + SSL representation pending) | PARTIAL |
| 11.3 | Super admin platform (API module `platform` exists; no admin UI) | PARTIAL |

## Phase 12 — Finalization
| # | Task | Status |
|---|---|---|
| 12.1 | E2E full journey | PARTIAL (`scripts/e2e-flow.mjs` 30/30 ✓; `documents-check.mjs` 55/55 ✓; puppeteer browser passes 17/17 + 24/24 ✓; not Playwright, no mobile-viewport public test yet) |
| 12.2 | Docker/Compose/Nginx/CI/backup scripts | NOT STARTED on this machine (no Docker installed) |
| 12.3 | docs/ + reports | COMPLETE (PROGRESS/TASKS/DECISIONS updated session 3; MORNING_REVIEW/KNOWN_ISSUES/TEST_REPORT/CONTINUATION_PROMPT maintained) |