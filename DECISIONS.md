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
