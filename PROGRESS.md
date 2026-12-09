# YourCMS — Progress Log

> Read this first if execution was interrupted. Each phase entry ends with **Next task**.

## Environment (verified)
- Windows 11, Node v22.23.4, pnpm 10.34.5, git 2.56.
- MySQL 8.4.13 service `MySQL84` listening on **127.0.0.1:3308** (root password stored in `apps/api/.env` — not committed).
- Redis: no Windows service installed; project-local build started from `.tools/redis` on 127.0.0.1:6379 (start with `scripts/dev-redis.ps1`).
- Docker desktop NOT installed → Docker/Compose/Nginx configs are provided but not executed locally (marked PARTIAL).

## Phase 0 — COMPLETE
- Repository was empty. Architecture recorded in ARCHITECTURE.md / DECISIONS.md.
- MySQL reachable, Redis obtained and running, plan created.
- **Next task**: Phase 1 foundation.

## Phase 1 — COMPLETE (foundation, database, API boot)

- **Ports.** Another local app already owns 4000/3000, so this project uses **API 4100**, **web 3100**, **public renderer 3101** (recorded in `.env.example`, `packages/config`).
- **Workspace toolchain.** 10 shared packages compile to their own `dist` (turbo: `pnpm build`); the API compiles with `tsc -p tsconfig.build.json` to `apps/api/dist` and runs with plain `node dist/main.js` (no ts-node at runtime).
- **Database.** 55 tables created by migration `1700000000000-InitialSchema.ts` (`SELECT COUNT(*) FROM information_schema.tables` = 56 incl. `schema_migrations`).
  - `apps/api/scripts/emit-schema.ts` regenerates the DDL from entity metadata for review (captures queries, never touches the DB).
  - All composite indexes are class-level: property-level `@Index(name, [cols])` silently keeps only the first column (ADR-011).
- **API.** Boots clean: helmet, compression, cookies, CORS, versioning (`/api/v1/*`), Swagger at `/api/docs`, health at `/api/v1/health` -> `{status:'ok', database:'ok'}`.
- **Auth module** (register/login/refresh/logout/me/switch-org/sessions/password/email-verify) is wired and route-mapped.
- **Next task**: seed data, then sites/pages APIs.

### Phase 1 follow-up — verified
- **Seed** (`node dist/database/seed.js`): 3 users (super admin / owner / editor), 25 permissions, 5 roles, 4 plans, organization `studio`, `growth` subscription, website `studio`.
  - Credentials live in `apps/api/.env` (`SEED_*`), printed by the seed.
- **Runtime build order**: `pnpm build` = packages first, then the API (the API type-checks packages through their emitted `.d.ts`).
- **Timestamps** are stamped by `TimestampSubscriber` (strict MySQL has no column defaults) — never rely on DB defaults in new code.
- **Smoke-tested against the running API**: `POST /api/v1/auth/login` -> tokens, `GET /api/v1/auth/me` -> user + organizations, bogus bearer -> 401.
- **Process note**: `Start-Process -RedirectStandardOutput` captures nothing reliably here; run servers via `run_in_background` jobs and read with `job_output`.
- **Next task**: sites + pages API (revisions, publish, preview links).

### Phase 1.5 — build pipeline corrected (verified)
- Bug found: package `tsc` inferred a common source root, emitting `dist/<pkg>/src/index.js` while
  `main` pointed at `dist/index.js` — every workspace import would have failed at runtime.
- Fix: `rootDir: "src"` per package + ordered `scripts/build.mjs` (ADR-012). All 10 packages build;
  `require("@yourcms/block-registry")` loads 37 blocks, design tokens load.
- Errors bubbles: `PLATFORM default` on json columns -> handled by seeds using `DeepPartial`;
  `Nest can't resolve ... SiteMemberRepository` -> `TenantsModule` now exports `TypeOrmModule` (ADR-014).

### Phase 2a — sites (verified against a running API)
- `sites` module: list/create per organization, read/update/archive per site, custom domains
  (add/update/remove, hostname validation, unique), site settings groups, activity audit.
- Files: `apps/api/src/sites/{sites.module,sites.controller,sites.service,sites.dto,site-serializer}.ts`.
- Verified: list, create (`demo-launch`), get, add domain, editor blocked from `site:create` (403),
  unknown site id -> 404 (tenant isolation).

### Phase 2b — pages: drafts, revisions, publishing (verified)
- `pages` module: CRUD, optimistic locking (`expectedVersion` -> 409 `VERSION_CONFLICT`),
  autosave/manual/publish revisions (bounded to 100/page), publish into immutable
  `page_publications`, unpublish, scheduled publish (cron sweep every minute), restore revision,
  preview links (sha256-hashed tokens), slug renames that leave 301 redirects, and a validate endpoint.
- Validation runs the shared pipeline with the *real* block registry, so unknown block types and
  bad props are rejected with 400 `INVALID_CONTENT` before anything is stored.
- `scripts/api-check.mjs` (`pnpm api:smoke`) exercises the whole lifecycle with Node fetch.
  Result: 16/16 PASS (create, round-trip, stale-write 409, save v2, publish, revisions, preview,
  schedule, unknown block 400, delete 204, gone 404).

### Build/runtime notes learned the hard way
- PowerShell 5.1 `Invoke-WebRequest` returns empty content and prompts in NonInteractive mode here;
  use Node `fetch` (scripts/api-check.mjs) for API checks.
- A killed background job can leave its `node` child alive holding the port. Check
  `Get-NetTCPConnection -State Listen -LocalPort 4100` and stop the owning PID before restarting.
- The API now binds `API_HOST` (default 127.0.0.1) so IPv4 and IPv6 loopback both work.

### Phase 2c — media library + storage drivers (verified)
- `storage` module: `LocalStorageDriver` (path-traversal safe) and `S3StorageDriver`
  (S3/MinIO/R2/B2 via `@aws-sdk/client-s3`), selected by `STORAGE_DRIVER`.
- `media` module: multipart upload (busboy, hard byte cap), MIME allow-list, SVG-safe
  dimension probing with sharp, per-site quota accounting, folders, alt text, raw streaming
  endpoint, and deletion of the stored object alongside the row.
- Keys are server-generated (`sites/<siteId>/<yyyy-mm>/<uuid>.<ext>`); the client filename is
  only ever a display value, so `../../etc/passwd.png` cannot escape the storage root.
- `scripts/media-check.mjs`: 15/15 PASS (upload, sharp dimensions, library listing, quota,
  alt text, folders, move, raw download, HTML rejection, traversal, cleanup, delete, 404).

### Bug found and fixed: stale local `.env` pointed at another project's port
- `apps/api/.env` still had `NEXT_PUBLIC_API_URL=http://localhost:4000` (another project owns
  4000/3000 on this machine), so media URLs pointed at a foreign server.
- Fixed the local env. Added `validateServerEnv()`: in production, loopback or non-HTTPS public
  URLs are a fatal startup error instead of a silent misconfiguration.
- Note: `packages/config/src/env.ts` reads `process.env` only; the API loads `.env` itself via
  `src/load-env.ts`. Any new script must import `../load-env` first.

### Phase 3a - themes (bundled catalog, install, activate)
- `ThemeCatalog` loads `themes/*/theme.json` at boot (pure JSON, no theme code is executed).
- `GET /themes`, `GET /themes/:slug` (with a full "what would this create" preview plan).
- `POST /sites/:siteId/theme/install/:slug` - creates only the pages the site is missing,
  so switching themes never destroys edited content; writes design tokens, header/footer
  trees, theme version snapshot and templates; `reset-slots` restores the header/footer.
- Bug found: the color validator rejected `oklch()` (used by every bundled theme). Widened
  the allow-list to modern CSS color functions while still rejecting `url()`, `expression`,
  `javascript:` and `color-mix()`. Verified with positive and negative cases.

### Phase 4 - renderer (JSON -> semantic HTML)
- `packages/renderer` implements renderers for all 37 registered block types plus a
  document renderer (head/SEO/JSON-LD/BASE_CSS). No React, no iframes, no user JS.
- Injection-proof primitives: text always escaped, URLs via allow-list (http/https/mailto/
  tel/relative, never `//` or `data:`), CSS values shape-checked before the style attribute.
- `scripts/renderer-check.mjs`: 60 checks PASS - registry parity (37/37), hostile content
  (`<script>`, `onerror=`, `javascript:`), unsafe links, and all 7 atlas theme pages
  rendered as complete documents with landmarks, canonical, title and no executable scripts.
