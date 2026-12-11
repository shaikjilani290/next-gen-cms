# KNOWN_ISSUES.md — YourCMS

_Last updated: 2026-12-10 (session 3, animation runtime increment). Statuses reflect verified behaviour on the macOS dev machine._

## Resolved this session (was open after session 2)

| # | Issue | Resolution |
|---|---|---|
| KI-1 | `sitemap.xml` 404 though robots.txt advertised it | **FIXED** — `GET /sitemap.xml` (host-resolved) + `GET /s/:slug/sitemap.xml` (dev); published, indexable routes only; drafts/noindex/preview excluded; covered by documents-check |
| KI-2 | Header/footer slots rendered LIVE (edits hit published sites immediately) | **FIXED** — ADR-018 versioned documents: drafts isolated, explicit publish, revisions, optimistic locking; browser + API verified |
| KI-6 | Animation engine: config UI + `data-anim*` output existed but **no runtime consumed them** | **FIXED** — ADR-019 trusted GSAP runtime: `packages/animation-engine` (helpers + served runtime IIFE), vendor assets same-origin with ETag/304, injection into published + preview pages, builder canvas live playback with sync/replay, reduced-motion + no-JS visibility contracts browser-verified; animation-check 36/36 + verify-animations 25/25. Remaining polish tracked as KI-14 |
| (new) | **CRITICAL data loss**: `PageContentService.normalize()` fell back to `emptyContent` on ANY validation failure — a schema-invalid save (bad preset/props/styles) silently replaced the page with an empty document and returned 200 | **FIXED** — invalid content now throws 400 INVALID_CONTENT; only null/undefined payloads normalise to empty. Regression checks: "content intact after rejected save" + "rejected save did not bump version" (animation-check) |
| (new) | Public ETag was random per request (`randomUUID`) — 304s impossible, caching useless | **FIXED** — stable sha1 ETag over page.id + publicationVersion + published doc versions; conditional GET verified (304 + invalidation on publish) |
| (new) | `PUT /theme/slots` DTO arrays corrupted by ValidationPipe implicit conversion (`design:type` Array + `enableImplicitConversion` turns object elements into `[]`) | **FIXED** — `unknown`-typed DTO props + service-layer validation; matrix-tested root cause documented in ADR-018 |

## Functional gaps (still open)

| # | Issue | Impact | Fix location / note |
|---|---|---|---|
| KI-3 | No UI for **layouts**, **navigation menus**, **SEO overrides/defaults**, **publishing queue**, **team management**, **billing** screens (reusable components DONE session 4; section library DONE session 4). | Dashboard incomplete vs master prompt Phase 6 screen list | `menus`/`menu_items` tables exist; decide menu strategy (navbar block `links` prop works today); layouts exist in theme manifests (`theme_templates`) but no editor; sections catalog lives in `sections/` (SECTION_LIBRARY.md) |
| KI-4 | **2 themes** bundled (`atlas` SaaS, `aurora` animated agency); target is ≥6 distinct professional themes | Theme library still sparse | `themes/<slug>/theme.json` validated by `themeManifestSchema`; inline `content.blocks` override supported (aurora uses it); **restart the API after adding a theme dir** (catalog scans at boot) |
| KI-5 | ~~Collections~~ **DONE session 4** (see COLLECTIONS.md / ADR-022: versioned entries, /c/ dynamic routes, renderer injection, builder picker, dashboard). Remaining collection follow-ups (schema publish flow, public pagination, per-entry SEO, retention) documented in COLLECTIONS.md limitations | Master prompt Phase 10 functional | Follow-ups are enhancements, not gaps |
| KI-7 | HTML ZIP importer not implemented (`packages/html-importer` stub; `import_jobs` table unused) | Master prompt Phase 7 missing | Secure pipeline: zip-slip/bomb/traversal guards, CSS subset conversion, asset import, manifest generation |
| KI-8 | Plugin system not implemented (`packages/plugin-sdk` stub; plugin tables unused) | Master prompt Phase 8 missing | Controlled SDK + bundled plugins + site-level activation + marketplace UI |
| KI-9 | Billing/quotas: plans + subscriptions seeded and `platform` module exists, but **no entitlement enforcement endpoints verified** and no UI | Master prompt Phase 11/SaaS missing | Enforce server-side: site/page/storage quotas, premium themes/plugins, team limits |
| KI-10 | Super admin UI missing (API module exists) | Master prompt Phase 12 missing | Platform stats, management modules, audit views |
| KI-11 | Domain ownership **verification flow** not implemented (domains add/remove ✓; `verificationToken`/`verifiedAt` fields exist but nothing verifies) | Custom domains cannot go live safely | TXT-token verification + DNS instructions UI + conflict prevention |
| KI-12 | Redis installed but unused at runtime: no public-route response caching layer (ETag/304 works but no server-side cache), no BullMQ queues, in-memory rate limiting only | Performance/scaling gap | Wire ioredis/bullmq (deps already present); cache published renders keyed by ETag |
| KI-13 | SEO **audit dashboard** missing (missing titles/descriptions, duplicate titles, alt text, broken links, heading hierarchy…) | Master prompt Phase 12/SEO tooling | Data is all queryable; needs an audit endpoint + UI |
| KI-14 | Animation runtime polish gaps (master prompt Phase 4 remainder): pinned sections / horizontal-scroll sections not implemented; no animation **timeline UI**; inspector has replay but no **pause/reset** controls. (Showcase theme DONE — aurora, session 3.) | Differentiation incomplete | Runtime core done+verified; timeline/pause are inspector+runtime extensions; pinned/horizontal need ScrollTrigger pin + matched-media handling |

## Engineering debt / risks

| # | Issue | Note |
|---|---|---|
| DE-1 | Editor canvas vs public output parity is by construction (same renderer) but **not covered by an automated diff test** | Add a check that renders a page both ways and compares normalized HTML |
| DE-2 | `Page.version` is a TypeORM `@VersionColumn`: increments on **every** save (publish, restore included) | Frontend re-syncs `expectedVersion` after publish/restore (toolbar + builder do; keep the invariant in new code). Document revisions use their own `draftVersion` counters |
| DE-3 | Browser E2E lives outside the repo (`~/.yourcms-dev/e2e/*.mjs`, needs puppeteer-core + system Chrome) | Move into `tests/e2e` with Playwright when that workspace lands |
| DE-4 | MySQL on this machine is **8.0.31** (8.4 has no Intel macOS build) | Migrations/entities are 8.0-compatible; re-verify on 8.4 in production-like envs |
| DE-5 | No Jest specs for `apps/web`; API specs partial | Prioritise tests around tree ops, store, documents service, public rendering |
| DE-6 | ~~`scripts/dev.mjs` default target is `api` only; services must be started individually~~ **ADDRESSED** — `scripts/dev-services.sh` (idempotent cold/warm start of MySQL+Redis+API+Web with health checks, `--build` flag) and `scripts/stop-services.sh` (ownership-verified stop) landed session 3; verified by full cold start + api-check. `scripts/dev.mjs` watch mode remains for development iteration | Harness caveat documented in CONTINUATION_PROMPT.md (launch via background-process tool inside the agent harness) |
| DE-7 | Public media URLs (`/media/<key>`) are unauthenticated by design (unguessable UUID keys); authenticated raw stream also exists | Re-check in the security sweep whether tenant-scoped media tokens are desired |
| DE-8 | Starter content for `/contact` includes a `form` block with `formId: ""` | Builder canvas now shows an actionable dashed placeholder ("No form selected — choose one in the inspector"); public output renders nothing until a published form is linked. Consider auto-linking the site's first form on install |
| DE-9 | DTO array-typed properties are a trap under the global ValidationPipe (see ADR-018) | Any new DTO carrying nested content arrays must use `unknown`/Object-typed props + service validation |
| DE-10 | Header/footer document drafts have no **draft preview** (preview opens the published site) | A token-gated preview endpoint rendering a page with draft slots would close the loop; decide publish-semantics for slots first (currently: published on explicit publish) |

## Security review status

Verified working (with evidence): tenant isolation (cross-site page/document access 403/404 in
e2e-flow + documents-check), upload traversal rejection + sanitised names (media-check),
renderer escaping of `<script>`/`onerror=`/`javascript:` URLs (renderer-check), preview tokens
hashed (sha256) + expiry + noindex, stale-write 409 optimistic locking (pages AND documents),
permission-guarded routes, refresh-cookie rotation (HttpOnly, same-site scope), document content
validated through the canonical pipeline before save (unknown blocks / bad tokens → 400).

Not yet done: full negative-test sweep (host-header manipulation, quota bypass, XSS payloads in
every prop type, malicious archives), dependency vulnerability audit (`pnpm audit`), CSP headers
for public pages, rate-limit store hardening, SEO/audit tooling security (KI-13).