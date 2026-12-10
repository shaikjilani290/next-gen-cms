# KNOWN_ISSUES.md — YourCMS

_Last updated: 2026-12-10 (session 2). Statuses reflect verified behaviour on the macOS dev machine._

## Functional gaps

| # | Issue | Impact | Fix location / note |
|---|---|---|---|
| KI-1 | `sitemap.xml` returns 404 although `robots.txt` advertises `{origin}/sitemap.xml` | SEO completeness | Implement in `public-routes.ts` / `PublicRenderService`; list published pages of the resolved site |
| KI-2 | Header/footer **slots** render live: editing a slot tree changes published pages immediately (slots are not part of the publication snapshot) | Publish-semantics ambiguity — "unpublished global changes must not alter published sites" (master prompt Phase 12) is currently violated for header/footer | Decide: snapshot slots into publications, or gate slot edits behind publish. `renderPage` reads `headerFooter()` live |
| KI-3 | No UI for header/footer builders, global styles (tokens), layouts, navigation menus, reusable components, SEO overrides, publishing queue, team management, billing | Dashboard incomplete vs master prompt Phase 6 screen list | APIs partially exist (`/theme/slots`, `/theme/styles`); menus/reusable/components have DB tables but no API modules |
| KI-4 | Only **1 theme** bundled (`atlas`); target is ≥6 distinct professional themes | Theme library looks sparse | `themes/<slug>/theme.json` validated by `themeManifestSchema`; starter-content generates pages for any manifest |
| KI-5 | Collections & forms: entities/tables exist, **no API or UI**; `collection-list`/`collection-entry`/`form` blocks render empty shells publicly | Phases 19–20 not functional | Need API modules + public submit/list endpoints + renderer data injection |
| KI-6 | Animation engine: builder config UI writes `animation` JSON and the renderer emits `data-anim` attributes, but **no runtime consumes them** (`packages/animation-engine` is a stub) | Animations configured by users do not play on public sites | Implement trusted GSAP/ScrollTrigger runtime served with published pages; respect prefers-reduced-motion |
| KI-7 | HTML ZIP importer not implemented (`packages/html-importer` stub; `import_jobs` table unused) | Phase 17 missing | Secure pipeline: zip-slip/bomb guards, PostCSS subset, asset import, manifest generation |
| KI-8 | Plugin system not implemented (`packages/plugin-sdk` stub; plugin tables unused) | Phase 18 missing | Controlled SDK + bundled plugins + site-level activation + marketplace UI |
| KI-9 | Billing/quotas: plans + subscriptions seeded and `platform` module exists, but **no entitlement enforcement endpoints verified** and no UI | Phase 23 missing | Enforce server-side: site/page/storage quotas, premium themes/plugins, team limits |
| KI-10 | Super admin UI missing (API module exists) | Phase 24 missing | Platform stats, management modules, audit views |
| KI-11 | Domain ownership **verification flow** not implemented (domains can be added/removed; `status`/`verifiedAt` fields exist but nothing verifies) | Phase 25 partial | TXT-token verification + DNS instructions UI + conflict prevention |
| KI-12 | Redis installed but unused at runtime: no public-route caching, no BullMQ queues, in-memory rate limiting only | Phase 28 performance | Wire ioredis/bullmq (deps already in `apps/api/package.json`); cache published renders keyed by etag |

## Engineering debt / risks

| # | Issue | Note |
|---|---|---|
| DE-1 | Editor canvas vs public output parity is by construction (same renderer) but **not covered by an automated diff test** | Add a check that renders a page both ways and compares normalized HTML |
| DE-2 | `Page.version` is a TypeORM `@VersionColumn`: it increments on **every** save, including publish and revision restore | Frontend must re-sync `expectedVersion` after publish/restore (toolbar does; keep this invariant in new code) |
| DE-3 | Browser E2E lives outside the repo (`~/.yourcms-dev/e2e/verify-ui.mjs`, needs puppeteer-core + system Chrome) | Move into `tests/e2e` with Playwright when that workspace lands |
| DE-4 | MySQL on this machine is **8.0.31** (8.4 has no Intel macOS build) | Migrations/entities are 8.0-compatible; re-verify on 8.4 in production-like envs |
| DE-5 | No Jest specs for `apps/web`; API specs are partial (`registry.spec.ts` etc.) | Prioritise tests around tree ops, store, and public rendering |
| DE-6 | `scripts/dev.mjs` default target is `api` only; web must be started separately (or `YOURCMS_DEV_TARGETS=api,web`) | Consider a one-command dev startup for this machine |
| DE-7 | Public media URLs (`/media/<key>`) are unauthenticated by design (keys are unguessable UUID paths); the raw authenticated stream also exists | Re-check in the Phase 27 security sweep whether tenant-scoped media tokens are desired |
| DE-8 | Starter content for `/contact` includes a `form` block with `formId: ""` | Renders a placeholder until forms land (KI-5); consider omitting the block or linking to the first created form |

## Security review status (Phase 27 prep)

Verified working (with evidence): tenant isolation (cross-site page access 403/404 in e2e-flow),
upload traversal rejection + sanitised names (media-check), renderer escaping of `<script>`/
`onerror=`/`javascript:` URLs (renderer-check), preview tokens hashed (sha256) + expiry + noindex,
stale-write 409 (optimistic locking), permission-guarded routes (editor blocked from site:create in
theme-check/api-check history), refresh-cookie rotation with HttpOnly + same-site scope.

Not yet done: full negative-test sweep (host-header manipulation, quota bypass, XSS payloads in
every prop type, malicious archives, privilege escalation), dependency vulnerability audit
(`pnpm audit`), CSP headers for public pages, rate-limit store hardening.