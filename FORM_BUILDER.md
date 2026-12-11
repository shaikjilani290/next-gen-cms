# FORM_BUILDER.md — Module documentation

_Implemented and verified: session 4 (2026-12-10). Semantics rationale: ADR-021. Complements
REUSABLE_COMPONENTS.md (ADR-020) and SECTION_LIBRARY.md._

The visual form builder lets site owners create forms (blank or from templates), configure
fields server-validated, publish them, drop the **Form** block into any page, collect
submissions from the public site, and manage those submissions in the dashboard — including
CSV export.

## Database

**`forms`** (extended by migration `1700000003000-FormsVersioning`) — ADR-018/020 pattern:

| Column | Notes |
|---|---|
| `id`, `siteId`, `name` | site-owned form |
| `publicKey` | unguessable per-form submit identifier (unique per site); issued at creation, **exposed in API detail only while published** |
| `fields` / `publishedFields` | draft vs published `FormFieldDef[]` JSON |
| `status` | `draft` \| `published` \| `archived` (`isActive` mirrors non-archived) |
| `draftVersion` / `publishedVersion` | independent counters (optimistic locking on drafts) |
| `settings` | `FormSettings` JSON (success message, submit label, safe redirect, notifications, **server-managed honeypot field name**) |
| `retentionDays`, `submissionCount`, timestamps, `updatedByUserId` | lifecycle metadata |

**`form_revisions`**: bounded history (newest **100** per form), snapshots `{fields, settings}`
on create/update/publish/restore with `changeKind`.

**`form_submissions`** (unchanged schema): `data` JSON, `status`
(new|read|replied|spam|archived), `ipHash` (sha256, salted — raw IPs are never stored),
`referrer`, `userAgent` (both sanitized/truncated), `spamScore`, `readAt`.

**`form_fields`**: legacy normalized table — **superseded** by the JSON `fields` payload and
retained unused (migration backfills any legacy rows into the JSON pair).

### Field definition (`FormFieldDef`)

13 types: `text`, `email`, `phone`, `number`, `textarea`, `select`, `radio`, `checkbox`,
`consent`, `date`, `time`, `url`, `hidden` (submit button is implicit). Per-field config:
`key` (unique, `[a-z][a-z0-9_]{1,63}`), `label`, `required`, `placeholder`, `defaultValue`,
`helpText`, `minLength`/`maxLength`, `min`/`max` (number), `options` (select/radio, ≤50,
unique values), `pattern` (**named allow-list only**: alphanumeric|numeric|postal|phone —
custom user regex is rejected: safe execution characteristics), `errorMessage`, `width`
(full|half), `consentLabel`, `hiddenValue`. Max 60 fields per form.

## API

**Admin** (`/api/v1`, site-scoped, `form:read` / `form:write`; publish requires `page:publish`
— consistent with components):

| Route | Notes |
|---|---|
| `GET/POST /sites/:siteId/forms` | list (search/status/page) / create draft |
| `GET /sites/:siteId/forms/published-map` | render map (declared before `:formId`) |
| `GET/PATCH/DELETE /sites/:siteId/forms/:formId` | detail / update draft (`expectedVersion` → 409) / delete (**409 FORM_IN_USE** while submissions or page/document references exist) |
| `POST .../publish` · `.../archive` · `.../unarchive` · `.../duplicate` | lifecycle |
| `GET/POST .../revisions[/:revisionId[/restore]]` | history + restore into draft |
| `GET .../submissions` (status/search/page) · `GET/PATCH/DELETE .../submissions/:id` · `POST .../submissions/bulk` | submission management |
| `GET .../submissions.csv` | CSV export — **formula-injection guarded** (cells starting with `= + - @ TAB CR` are apostrophe-prefixed; RFC4180 quoting; private columns excluded) |

**Public** (unauthenticated by design): `POST /api/v1/public/forms/:publicKey/submit`

1. Resolves the form by `publicKey` **and status published** — drafts/archived/unknown → 404
   (existence never leaks).
2. Per-(form, IP) in-memory rate limit: 10/min → 429 + `Retry-After` (Redis-backed limiting
   lands with the performance phase, KI-12). Global Throttler also applies.
3. Accepts the runtime's JSON (`{data:{…}}`) **and** the no-JS native urlencoded POST.
4. Server-side validation against **published fields only** — required, type formats (email,
   phone, url, date, time), number ranges, option membership, named patterns, length bounds;
   unknown keys stripped; per-value caps (2 KB / 5 KB textarea); 10 KB payload cap.
5. Honeypot (server-generated hidden field): filled → row stored `status=spam`,
   `spamScore=spam`, but the client still gets success (bots learn nothing).
6. Consent fields record `__consentAt`; hidden fields fall back to their managed value.
7. IP stored only as salted sha256; referrer/userAgent sanitized + truncated.
8. Notifications via `MailService.sendFormNotification` — the **local dev adapter stores
   messages; external delivery is never claimed**.
9. Response: JSON clients get `{ok, successMessage, redirect}`; urlencoded clients get a 303
   to the safe **relative** `redirectUrl` (absolute/javascript URLs rejected at save) or a
   minimal thank-you page.

## Rendering pipeline

- The **Form** block (canonical registry) carries `formId`, `layout`, `showLabels`,
  `submitLabel`/`successMessage` overrides. `PublicRenderService` builds the site's
  `renderMap` (published snapshots only) and passes it as renderer context `forms`; the page
  ETag includes referenced forms' `publishedVersion` **and** disabled/key state, so publishing
  or archiving a form invalidates cached pages (304 behavior verified).
- `formRenderer` emits semantic, accessible markup for all 13 types (labels, help text,
  per-field error containers, radio fieldsets, consent checkboxes, managed hidden inputs,
  width classes, two-column grids) + the hidden honeypot input + a root-relative action URL.
- **Preview mode**: builder canvas and tokened page previews pass entries with `publicKey`
  stripped → no action attribute + `data-yc-form-preview` → the runtime shows a
  "Preview only" notice instead of submitting. Previews never create real submissions.
- **Unpublished/archived**: public output renders nothing for unknown refs (no leak);
  archived forms with published snapshots render a static "no longer accepting submissions"
  notice; the builder canvas shows actionable placeholders (dashed box) via `formNames` —
  builder mode is signalled by the presence of `formNames` in context.
- **`/form-runtime.js`** (platform-owned, `packages/renderer/runtime/`, served same-origin
  with content-hash ETag): intercepts submit → fetch JSON → inline success (hides fields,
  shows message, follows only safe relative redirects) or per-field error rendering + 429
  notice. Without JS, the native urlencoded POST fallback works (303/thank-you page).

## Dashboard UI

- `/sites/:siteId/forms` — list (status badges incl. "Draft changes", field/submission
  counts), search + status filters, create modal with **8 templates** (contact, business
  inquiry, newsletter signup, quote request, appointment, admissions inquiry, customer
  feedback, event registration — `lib/form-templates.ts`), duplicate, archive/unarchive,
  delete with usage-aware 409 toast.
- `/sites/:siteId/forms/:formId` — editor with three tabs:
  - **Fields**: add from the 13-type library, drag-reorder (+ ↑↓ buttons), per-field property
    panel (all config incl. options editor and named patterns), optimistic-lock save with
    409 reload prompt, unsaved-changes guard.
  - **Settings**: success message, submit label, safe redirect, notification toggle + email,
    retention days, honeypot info (server-managed).
  - **Submissions**: status filter + search + pagination, detail modal (data, referrer, UA,
    hashed-IP prefix, consent), per-row and bulk status actions, bulk delete, CSV export.
  - Header: inline name edit, Preview (canonical renderer modal with draft fields in preview
    mode), History (revisions drawer), Save draft, Publish.
- Builder: the Form block's `formId` prop gets a dedicated **Form picker** control
  (`aria-label="Form"`) listing site forms with status suffixes + unpublished warnings.

## Tests

- `scripts/forms-check.mjs` (`pnpm forms:check`) — **96/96**: validation matrices (fields,
  settings, honeypot management, locking), publish lifecycle, public submissions (valid,
  5 invalid classes, unknown-key stripping, honeypot spam, urlencoded 303 + thank-you
  fallback, rate limit 429 + Retry-After, cross-tenant/unknown-key 404), submissions
  management (filters, search, hashed IP, statuses, bulk, CSV formula guard + quoting +
  private-column exclusion), lifecycle (duplicate, archive fallback + delete guards incl.
  page references), revisions + restore, permissions (editor drafts/cannot publish,
  outsider 404), end-to-end render (action URL, honeypot, 13-type markers, runtime script,
  hidden managed value, ETag invalidation on publish AND archive, preview mode, unpublished
  refs render nothing), published-map shape/scoping.
- `verify-forms.mjs` browser pass — **24/24**: list page + nav, template creation → editor,
  field add/configure, settings tab, save/publish, preview modal, revisions drawer, builder
  insertion + Form picker + canvas render, **real public submission with inline runtime
  success**, submissions dashboard + detail + status update, CSV button, zero page errors.
  Screenshots `docs/screenshots/session-4/14..19`.
- Comprehensive render smoke (22/22 markers) during development validated every field type,
  two-column layout, help/error hooks, and both submission fallbacks.

## Known limitations

- No per-form submission retention purge job yet (retentionDays is policy metadata; purge
  scheduling lands with the worker/Redis phase).
- Rate limiting is in-memory per process (single-node dev; Redis version tracked in KI-12).
- No form-level analytics/usage stats beyond submission counts.
- Templates are frontend constants (server validation applies to everything they create).
- Notification emails use the local dev adapter only until SMTP credentials exist.