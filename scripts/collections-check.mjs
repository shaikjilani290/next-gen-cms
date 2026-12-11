#!/usr/bin/env node
/**
 * Verification suite for dynamic collections (P1-C2 / ADR-022):
 *  - collection CRUD + slug/name/settings validation, schemaVersion locking
 *  - field schema (all 9 types, reference targets, strict validation)
 *  - entries: draft/published versioning (publishedData snapshots), strict
 *    per-type data validation, unknown-key stripping, slug auto-generation +
 *    collision suffixes, slug lock on published entries, optimistic locking
 *  - revisions: snapshots on create/update/publish/restore, content omission
 *  - lifecycle: archive/unarchive, soft delete, collection delete cascade
 *  - render-map: published entries only, presentation resolution
 *  - public dynamic routes /s/:site/c/:collection[/:entry]: listing template,
 *    detail template (h1, meta, cover, body, dl fields, reference links,
 *    back link), 404s (unknown collection/entry/draft/archived, routes off),
 *    empty state, ETag stability + invalidation on entry publish + 304s
 *  - sitemap includes collection listing + entry URLs (route-enabled only)
 *  - collection-list / collection-entry blocks inside ordinary pages:
 *    published entries only, filter/order/pageSize props, unresolved refs
 *    render nothing publicly, page ETag tracks referenced collections
 *  - permissions: editor drafts but cannot publish; cross-tenant denial
 *  - reserved /c/ page-slug guard
 *
 * Usage: node scripts/collections-check.mjs   (API on 4100, owner seed account)
 */

import http from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const base = process.env.YOURCMS_API_URL ?? "http://127.0.0.1:4100/api/v1";
const root = base.replace(/\/api\/v1$/, "");
const rootUrl = new URL(root);

// Dev seed editor credentials come from the gitignored API .env (never hardcode).
function seedEnv(name) {
  if (process.env[name]) return process.env[name];
  try {
    const envFile = readFileSync(join(process.cwd(), "apps/api/.env"), "utf8");
    const match = envFile.match(new RegExp(`^${name}=(.*)$`, "m"));
    return match ? match[1].trim() : "";
  } catch {
    return "";
  }
}

let passed = 0;
let failed = 0;
function ok(condition, label, detail = "") {
  if (condition) { passed += 1; console.log("PASS " + label + (detail ? ` - ${detail}` : "")); }
  else { failed += 1; console.log("FAIL " + label + (detail ? ` - ${detail}` : "")); process.exitCode = 1; }
}

async function call(path, { method = "GET", token, body } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text.slice(0, 300) }; }
  return { status: response.status, json, headers: response.headers };
}

async function rawGet(path) {
  const response = await fetch(root + path);
  return { status: response.status, text: await response.text(), etag: response.headers.get("etag") };
}

/** Conditional GET via raw http: undici fetch injects cache-control: no-cache. */
function conditionalStatus(path, etag) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: rootUrl.hostname, port: rootUrl.port, path: rootUrl.pathname.replace(/\/$/, "") + path, method: "GET", headers: { "If-None-Match": etag } },
      (res) => { res.resume(); resolve(res.statusCode); },
    );
    req.on("error", reject);
    req.end();
  });
}

for (let attempt = 0; attempt < 40; attempt += 1) {
  try { if ((await fetch(base + "/health")).ok) break; } catch { await new Promise((r) => setTimeout(r, 1000)); }
}

const stamp = Date.now().toString(36);

/* ------------------------------------------------------------- setup */

const login = await call("/auth/login", { method: "POST", body: { email: "owner@yourcms.local", password: "0wner!Passw0rd-2026" } });
ok(login.status === 200, "login");
const token = login.json.accessToken;
const orgId = login.json.organizationId;

const site = await call("/organizations/" + orgId + "/sites", { method: "POST", token, body: { name: "Collections Test " + stamp, slug: `colltest-${stamp}` } });
ok(site.status === 201, "site created", site.json?.slug);
const siteId = site.json.id;
const siteSlug = site.json.slug;

// A published page makes the site live (canServe) and hosts block tests.
const startPage = await call(`/sites/${siteId}/pages`, { method: "POST", token, body: { title: "Start", slug: `/start-${stamp}` } });
ok(startPage.status === 201, "placeholder page created");
const startDetail = await call(`/sites/${siteId}/pages/${startPage.json.id}`, { token });
await call(`/sites/${siteId}/pages/${startPage.json.id}`, {
  method: "PATCH", token,
  body: {
    content: {
      schemaVersion: 1, pageId: startPage.json.id, settings: startDetail.json.content.settings,
      blocks: [{ id: `startblk${stamp}`, type: "heading", version: 1, props: { text: "Start", level: 1, align: "left", size: "xl", tone: "default", weight: "bold", balance: false, gradient: false, underlineAccent: false } }],
    },
    expectedVersion: startDetail.json.version,
  },
});
ok((await call(`/sites/${siteId}/pages/${startPage.json.id}/publish`, { method: "POST", token, body: {} })).status === 201, "placeholder published (site live)");

/* ------------------------------------- 1. collection CRUD + validation */

const authors = await call(`/sites/${siteId}/collections`, {
  method: "POST", token,
  body: { name: "Authors", hasRoutes: true, settings: { titleField: "name" } },
});
ok(authors.status === 201 && authors.json?.slug === "authors", "collection created (auto slug, create-time settings accepted)", `sv${authors.json?.schemaVersion}`);
const authorsId = authors.json?.id;

const shortName = await call(`/sites/${siteId}/collections`, { method: "POST", token, body: { name: "X" } });
ok(shortName.status === 400, "short name rejected 400", `code ${shortName.json?.error?.code ?? "dto-validation"}`);

const badSlug = await call(`/sites/${siteId}/collections`, { method: "POST", token, body: { name: "Bad Slug", slug: "Not A Slug!" } });
ok(badSlug.status === 400 && badSlug.json?.error?.code === "INVALID_SLUG", "invalid slug pattern rejected 400");

const dupSlug = await call(`/sites/${siteId}/collections`, { method: "POST", token, body: { name: "Other", slug: "authors" } });
ok(dupSlug.status === 409 && dupSlug.json?.error?.code === "SLUG_TAKEN", "duplicate slug rejected 409");

const badLayout = await call(`/sites/${siteId}/collections`, { method: "POST", token, body: { name: "Bad Layout", settings: { listLayout: "weird" } } });
ok(badLayout.status === 400 && badLayout.json?.error?.code === "INVALID_SETTINGS", "invalid listLayout rejected at create 400");

const authorsFields = await call(`/sites/${siteId}/collections/${authorsId}/fields`, {
  method: "PUT", token,
  body: { fields: [{ fieldKey: "name", type: "text", label: "Name", required: true }, { fieldKey: "bio", type: "textarea", label: "Bio" }], expectedSchemaVersion: authors.json.schemaVersion },
});
ok(authorsFields.status === 200 && authorsFields.json?.schemaVersion === authors.json.schemaVersion + 1 && authorsFields.json?.fields?.length === 2, "fields replaced (schemaVersion bumped)");

const refUpdate = await call(`/sites/${siteId}/collections/${authorsId}`, { method: "PATCH", token, body: { settings: { titleField: "nonexistent" }, expectedSchemaVersion: authorsFields.json.schemaVersion } });
ok(refUpdate.status === 400 && refUpdate.json?.error?.code === "INVALID_SETTINGS", "update-time settings field ref validated 400");

const staleSchema = await call(`/sites/${siteId}/collections/${authorsId}`, { method: "PATCH", token, body: { description: "stale", expectedSchemaVersion: 1 } });
ok(staleSchema.status === 409 && staleSchema.json?.error?.code === "VERSION_CONFLICT", "stale schemaVersion rejected 409");

/* ------------------------------------------------------ 2. blog schema */

const blog = await call(`/sites/${siteId}/collections`, { method: "POST", token, body: { name: "Blog", slug: `blog-${stamp}`, description: "Testing the dynamic collection pipeline.", hasRoutes: true } });
ok(blog.status === 201 && blog.json?.routeBase === `blog-${stamp}`, "blog collection created", `slug ${blog.json?.slug}`);
const blogId = blog.json?.id;

const blogFieldsBody = [
  { fieldKey: "title", type: "text", label: "Title", required: true },
  { fieldKey: "slug", type: "text", label: "Slug" },
  { fieldKey: "excerpt", type: "textarea", label: "Excerpt" },
  { fieldKey: "body", type: "textarea", label: "Body" },
  { fieldKey: "cover", type: "image", label: "Cover image" },
  { fieldKey: "category", type: "select", label: "Category", options: [{ label: "News", value: "news" }, { label: "Tutorial", value: "tutorial" }, { label: "Opinion", value: "opinion" }] },
  { fieldKey: "featured", type: "boolean", label: "Featured" },
  { fieldKey: "views", type: "number", label: "Views" },
  { fieldKey: "pub_date", type: "date", label: "Publication date" },
  { fieldKey: "link", type: "url", label: "Website" },
  { fieldKey: "author_ref", type: "reference", label: "Author", referenceCollectionId: authorsId },
];
const blogFields = await call(`/sites/${siteId}/collections/${blogId}/fields`, { method: "PUT", token, body: { fields: blogFieldsBody, expectedSchemaVersion: blog.json.schemaVersion } });
ok(blogFields.status === 200 && blogFields.json?.fields?.length === 11, "blog fields replaced (11 fields, all 9 types)");

const fieldErrors = [
  ["unsupported type", [{ fieldKey: "t1", type: "string", label: "T" }], "INVALID_FIELDS"],
  ["duplicate fieldKey", [{ fieldKey: "t1", type: "text", label: "A" }, { fieldKey: "t1", type: "text", label: "B" }], "INVALID_FIELDS"],
  ["bad key pattern", [{ fieldKey: "1bad", type: "text", label: "T" }], "INVALID_FIELDS"],
  ["select without options", [{ fieldKey: "s1", type: "select", label: "S" }], "INVALID_FIELDS"],
  ["options on text", [{ fieldKey: "t2", type: "text", label: "T", options: [{ label: "a", value: "a" }] }], "INVALID_FIELDS"],
  ["self reference", [{ fieldKey: "r1", type: "reference", label: "R", referenceCollectionId: blogId }], "INVALID_FIELDS"],
  ["missing reference target", [{ fieldKey: "r2", type: "reference", label: "R", referenceCollectionId: "00000000-0000-0000-0000-000000000000" }], "INVALID_FIELDS"],
];
for (const [label, fields, code] of fieldErrors) {
  const res = await call(`/sites/${siteId}/collections/${blogId}/fields`, { method: "PUT", token, body: { fields } });
  ok(res.status === 400 && res.json?.error?.code === code, `field validation: ${label} rejected 400`);
}

const blogSettings = await call(`/sites/${siteId}/collections/${blogId}`, {
  method: "PATCH", token,
  body: { settings: { titleField: "title", slugField: "slug", excerptField: "excerpt", imageField: "cover", bodyField: "body", listLayout: "cards", listPageSize: 12, listColumns: 3, listOrderBy: "published-desc" }, expectedSchemaVersion: blogFields.json.schemaVersion },
});
ok(blogSettings.status === 200, "blog settings saved");

const listRes = await call(`/sites/${siteId}/collections?search=Blog`, { token });
ok(listRes.status === 200 && listRes.json?.items?.some((item) => item.id === blogId), "collection list + search works");

/* ------------------------------------------------------- 3. entries */

const jane = await call(`/sites/${siteId}/collections/${authorsId}/entries`, { method: "POST", token, body: { data: { name: "Jane Doe", bio: "Writes things." } } });
ok(jane.status === 201 && jane.json?.slug === "jane-doe" && jane.json?.status === "draft", "entry created (auto slug from titleField)");
ok((await call(`/sites/${siteId}/collections/${authorsId}/entries/${jane.json.id}/publish`, { method: "POST", token, body: {} })).status === 201, "author entry published");

const e1Data = {
  title: "Hello World",
  excerpt: "A short excerpt.",
  body: "First post body.\n\nSecond paragraph.",
  cover: "https://example.com/cover.jpg",
  category: "news",
  featured: true,
  views: 40,
  pub_date: "2026-06-01",
  link: "https://example.com/post",
  author_ref: jane.json.id,
};
const e1 = await call(`/sites/${siteId}/collections/${blogId}/entries`, { method: "POST", token, body: { data: e1Data } });
ok(e1.status === 201 && e1.json?.slug === "hello-world", "entry E1 created (slug hello-world)", `v${e1.json?.version}`);
const e1Id = e1.json?.id;

const e2 = await call(`/sites/${siteId}/collections/${blogId}/entries`, { method: "POST", token, body: { data: { title: "Hello World", body: "Second post body.", category: "tutorial", views: 7 }, sortOrder: 5 } });
ok(e2.status === 201 && e2.json?.slug === "hello-world-2" && e2.json?.sortOrder === 5, "slug collision gets -2 suffix");
const e2Id = e2.json?.id;

const e3 = await call(`/sites/${siteId}/collections/${blogId}/entries`, { method: "POST", token, body: { slug: "secret-draft", data: { title: "Secret Draft Headline", body: "Draft content that must never leak.", category: "news" } } });
ok(e3.status === 201 && e3.json?.slug === "secret-draft" && e3.json?.status === "draft", "explicit slug entry stays draft");
const e3Id = e3.json?.id;

const dataErrors = [
  ["missing required title", { body: "x" }, "title"],
  ["invalid number", { title: "T", views: "abc" }, "views"],
  ["invalid date", { title: "T", pub_date: "06-01-2026" }, "pub_date"],
  ["select outside options", { title: "T", category: "invalid" }, "category"],
  ["script cover", { title: "T", cover: "javascript:alert(1)" }, "cover"],
  ["invalid url", { title: "T", link: "not a url" }, "link"],
];
for (const [label, data, key] of dataErrors) {
  const res = await call(`/sites/${siteId}/collections/${blogId}/entries`, { method: "POST", token, body: { data } });
  const errors = res.json?.error?.details?.errors ?? [];
  ok(res.status === 400 && res.json?.error?.code === "ENTRY_VALIDATION_FAILED" && errors.some((error) => error.key === key), `entry validation: ${label} rejected 400`);
}

const strip = await call(`/sites/${siteId}/collections/${blogId}/entries`, { method: "POST", token, body: { data: { title: "Strip Test", body: "x", hack: "pwn" } } });
ok(strip.status === 201 && !("hack" in (strip.json?.data ?? {})), "unknown data keys stripped");

const e1Update = await call(`/sites/${siteId}/collections/${blogId}/entries/${e1Id}`, { method: "PATCH", token, body: { data: { ...e1Data, views: 42 }, expectedVersion: e1.json.version } });
ok(e1Update.status === 200 && e1Update.json?.version === e1.json.version + 1, "entry update bumps version");

const staleEntry = await call(`/sites/${siteId}/collections/${blogId}/entries/${e1Id}`, { method: "PATCH", token, body: { data: e1Data, expectedVersion: 1 } });
ok(staleEntry.status === 409 && staleEntry.json?.error?.code === "VERSION_CONFLICT", "stale entry version rejected 409");

ok((await call(`/sites/${siteId}/collections/${blogId}/entries/${e1Id}/publish`, { method: "POST", token, body: { expectedVersion: 1 } })).status === 409, "stale publish rejected 409");
const pubE1 = await call(`/sites/${siteId}/collections/${blogId}/entries/${e1Id}/publish`, { method: "POST", token, body: { expectedVersion: e1Update.json.version } });
ok(pubE1.status === 201 && pubE1.json?.status === "published" && pubE1.json?.publishedVersion === 1, "entry published (snapshot taken)");

const slugLock = await call(`/sites/${siteId}/collections/${blogId}/entries/${e1Id}`, { method: "PATCH", token, body: { slug: "new-slug", expectedVersion: pubE1.json.version } });
ok(slugLock.status === 400 && slugLock.json?.error?.code === "SLUG_LOCKED", "published slug immutable 400");

const isolation = await call(`/sites/${siteId}/collections/${blogId}/entries/${e1Id}`, {
  method: "PATCH", token,
  body: { data: { ...e1Data, title: "Hello World Edited", views: 99 }, expectedVersion: pubE1.json.version },
});
ok(
  isolation.status === 200 && isolation.json?.data?.title === "Hello World Edited" && isolation.json?.publishedData?.title === "Hello World" && isolation.json?.hasUnpublishedChanges === true,
  "draft edit isolated from publishedData",
);

ok((await call(`/sites/${siteId}/collections/${blogId}/entries/${e2Id}/publish`, { method: "POST", token, body: {} })).status === 201, "entry E2 published");
const archived = await call(`/sites/${siteId}/collections/${blogId}/entries/${e2Id}/archive`, { method: "POST", token, body: {} });
ok(archived.status === 201 && archived.json?.status === "archived", "entry archived");
ok((await rawGet(`/s/${siteSlug}/c/blog-${stamp}/${e2.json.slug}`)).status === 404, "archived entry 404s publicly");
const unarchived = await call(`/sites/${siteId}/collections/${blogId}/entries/${e2Id}/unarchive`, { method: "POST", token, body: {} });
ok(unarchived.status === 201 && unarchived.json?.status === "published", "unarchive restores published state");

const e4 = await call(`/sites/${siteId}/collections/${blogId}/entries`, { method: "POST", token, body: { data: { title: "Trash Me", body: "x", category: "news" } } });
await call(`/sites/${siteId}/collections/${blogId}/entries/${e4.json.id}/publish`, { method: "POST", token, body: {} });
ok((await call(`/sites/${siteId}/collections/${blogId}/entries/${e4.json.id}`, { method: "DELETE", token })).status === 200, "entry soft-deleted");
ok((await call(`/sites/${siteId}/collections/${blogId}/entries/${e4.json.id}`, { token })).status === 404, "deleted entry 404s");

const draftList = await call(`/sites/${siteId}/collections/${blogId}/entries?status=draft`, { token });
ok(draftList.status === 200 && draftList.json?.items?.every((item) => item.status === "draft") && draftList.json?.meta?.total >= 2, "entry list status filter + meta");
const searchList = await call(`/sites/${siteId}/collections/${blogId}/entries?search=Hello`, { token });
ok(searchList.json?.meta?.total >= 2, "entry list search works", `${searchList.json?.meta?.total} hits`);

/* -------------------------------------------------------- 4. revisions */

const revs = await call(`/sites/${siteId}/collections/${blogId}/entries/${e1Id}/revisions`, { token });
ok(revs.status === 200 && revs.json?.items?.length >= 4, "revision history recorded", revs.json?.items?.map((item) => item.changeKind).join(","));
ok(revs.json.items.every((item) => item.content === undefined), "revision list omits content");
const firstRev = revs.json.items[revs.json.items.length - 1];
const revDetail = await call(`/sites/${siteId}/collections/${blogId}/entries/${e1Id}/revisions/${firstRev.id}`, { token });
ok(revDetail.json?.content?.data?.views === 40, "revision detail carries content");
const restored = await call(`/sites/${siteId}/collections/${blogId}/entries/${e1Id}/revisions/${firstRev.id}/restore`, { method: "POST", token, body: {} });
ok(
  restored.status === 201 && restored.json?.data?.views === 40 && restored.json?.publishedData?.views === 42 && restored.json?.hasUnpublishedChanges === true,
  "restore reverts draft, published snapshot untouched",
);
const revsAfter = await call(`/sites/${siteId}/collections/${blogId}/entries/${e1Id}/revisions`, { token });
ok(revsAfter.json?.items?.some((item) => item.changeKind === "restore"), "restore snapshots a revision");

/* ------------------------------------------------------ 5. render-map */

const map = await call(`/sites/${siteId}/collections/render-map`, { token });
ok(map.status === 200 && Object.keys(map.json ?? {}).length === 2, "render-map scoped to site collections", `${Object.keys(map.json ?? {}).length}`);
const blogMap = map.json?.[blogId];
ok(blogMap?.entries?.length === 2 && blogMap.entries.every((entry) => entry.slug !== "secret-draft"), "render-map carries published entries only");
const e1Map = blogMap?.entries?.find((entry) => entry.slug === "hello-world");
ok(
  e1Map?.title === "Hello World" && e1Map?.excerpt === "A short excerpt." && e1Map?.image === "https://example.com/cover.jpg" && e1Map?.publishedVersion === 1 && typeof e1Map?.publishedAt === "string",
  "entry presentation resolved (title/excerpt/image/version)",
);
ok(Array.isArray(blogMap?.fields) && blogMap.fields.length === 11 && blogMap?.hasRoutes === true && typeof blogMap?.settings === "object", "collection shape (fields/settings/hasRoutes)");

/* ------------------------------------------- 6. public collection routes */

const blogPath = `/s/${siteSlug}/c/blog-${stamp}`;
const listing = await rawGet(blogPath);
ok(listing.status === 200, "collection listing renders");
ok(listing.text.includes(">Blog</h1>"), "listing h1 = collection name");
ok(listing.text.includes("Testing the dynamic collection pipeline."), "listing description paragraph");
ok(listing.text.includes(`<a href="/c/blog-${stamp}/hello-world"`), "listing entry link");
ok(listing.text.includes(`<a href="/c/blog-${stamp}/hello-world-2"`), "listing second entry link");
ok(!listing.text.includes("Secret Draft Headline"), "draft entry absent from listing");
ok((listing.text.match(/<article class="yc-collection-card"/g) ?? []).length === 2, "listing card count = published entries");
ok(listing.text.includes("https://example.com/cover.jpg"), "listing cover image");
ok(listing.text.indexOf(`<a href="/c/blog-${stamp}/hello-world-2"`) < listing.text.indexOf(`<a href="/c/blog-${stamp}/hello-world"`), "orderBy published-desc: newest first");

const detail = await rawGet(`${blogPath}/hello-world`);
ok(detail.status === 200, "entry detail renders");
ok(detail.text.includes("<h1>Hello World</h1>"), "detail h1 = entry title (publishedData)");
ok(detail.text.includes(`href="/c/blog-${stamp}"`) && detail.text.includes("← Blog"), "detail back link");
ok(detail.text.includes("<time"), "detail meta date");
ok(detail.text.includes("yc-entry-image") && detail.text.includes("https://example.com/cover.jpg"), "detail cover image");
ok(detail.text.includes("First post body.") && detail.text.includes("Second paragraph."), "detail body paragraphs");
ok(detail.text.includes("yc-entry-excerpt") && detail.text.includes("A short excerpt."), "detail excerpt lead");
ok(detail.text.includes("<dt>Category</dt><dd>News</dd>"), "detail dl select label");
ok(detail.text.includes("<dt>Featured</dt><dd>Yes</dd>"), "detail dl boolean");
ok(detail.text.includes("<dt>Views</dt><dd>42</dd>"), "detail dl number (published snapshot)");
ok(detail.text.includes("<dt>Publication date</dt><dd>2026-06-01</dd>"), "detail dl date");
ok(detail.text.includes('href="https://example.com/post"'), "detail dl url link");
ok(detail.text.includes(`<a href="/c/authors/jane-doe">Jane Doe</a>`), "detail reference link resolves");
ok(!detail.text.includes("<dt>Slug</dt>") && !detail.text.includes("<dt>Title</dt>") && !detail.text.includes("<dt>Body</dt>"), "detail dl excludes presentation fields");

const authorsListing = await rawGet(`/s/${siteSlug}/c/authors`);
ok(authorsListing.status === 200 && authorsListing.text.includes("Jane Doe"), "second collection listing works");

ok((await rawGet(`/s/${siteSlug}/c/nope-${stamp}`)).status === 404, "unknown collection 404");
ok((await rawGet(`${blogPath}/nope`)).status === 404, "unknown entry 404");
ok((await rawGet(`${blogPath}/secret-draft`)).status === 404, "draft entry 404 publicly");

const emptyCat = await call(`/sites/${siteId}/collections`, { method: "POST", token, body: { name: "Empty Cat", slug: `empty-cat-${stamp}`, hasRoutes: true } });
ok((await rawGet(`/s/${siteSlug}/c/empty-cat-${stamp}`)).text.includes("Nothing published yet."), "empty listing state renders");

const privateNotes = await call(`/sites/${siteId}/collections`, { method: "POST", token, body: { name: "Private Notes", slug: `private-notes-${stamp}` } });
await call(`/sites/${siteId}/collections/${privateNotes.json.id}/fields`, { method: "PUT", token, body: { fields: [{ fieldKey: "note", type: "text", label: "Note", required: true }] } });
const privateEntry = await call(`/sites/${siteId}/collections/${privateNotes.json.id}/entries`, { method: "POST", token, body: { data: { note: "hidden" } } });
await call(`/sites/${siteId}/collections/${privateNotes.json.id}/entries/${privateEntry.json.id}/publish`, { method: "POST", token, body: {} });
ok((await rawGet(`/s/${siteSlug}/c/private-notes-${stamp}`)).status === 404, "routes-off collection 404s despite published entry");
await call(`/sites/${siteId}/collections/${privateNotes.json.id}`, { method: "PATCH", token, body: { hasRoutes: true } });
ok((await rawGet(`/s/${siteSlug}/c/private-notes-${stamp}`)).status === 200, "enabling routes serves the listing");

const sitemap = await rawGet(`/s/${siteSlug}/sitemap.xml`);
ok(sitemap.status === 200, "sitemap serves");
ok(sitemap.text.includes(`/c/blog-${stamp}</loc>`), "sitemap includes collection listing");
ok(sitemap.text.includes(`/c/blog-${stamp}/hello-world</loc>`), "sitemap includes entry URL");
ok(!sitemap.text.includes(`/c/empty-cat-${stamp}`), "sitemap excludes entryless collection");

const etag1 = listing.etag;
const listingAgain = await rawGet(blogPath);
ok(Boolean(etag1) && listingAgain.etag === etag1, "listing ETag stable");
ok((await conditionalStatus(blogPath, etag1 ?? "")) === 304, "conditional listing GET -> 304");

/* ---------------------------------- 7. collection blocks inside pages */

async function publishPage(slug, title, blocks) {
  const created = await call(`/sites/${siteId}/pages`, { method: "POST", token, body: { title, slug } });
  if (created.status !== 201) return null;
  const detailPage = await call(`/sites/${siteId}/pages/${created.json.id}`, { token });
  const saved = await call(`/sites/${siteId}/pages/${created.json.id}`, {
    method: "PATCH", token,
    body: { content: { schemaVersion: 1, pageId: created.json.id, settings: detailPage.json.content.settings, blocks }, expectedVersion: detailPage.json.version },
  });
  if (saved.status !== 200) return null;
  const published = await call(`/sites/${siteId}/pages/${created.json.id}/publish`, { method: "POST", token, body: {} });
  return published.status === 201 ? created.json.id : null;
}

const headingBlock = { id: `collhd${stamp}`, type: "heading", version: 1, props: { text: "From the blog", level: 2, align: "left", size: "lg", tone: "default", weight: "bold", balance: false, gradient: false, underlineAccent: false } };
const pageA = await publishPage(`/coll-demo-${stamp}`, "Coll Demo", [
  headingBlock,
  { id: `collista${stamp}`, type: "collection-list", version: 1, props: { collectionId: blogId } },
]);
ok(Boolean(pageA), "page A (collection-list) published");
const pageAHtml = await rawGet(`/s/${siteSlug}/coll-demo-${stamp}`);
ok(pageAHtml.status === 200 && (pageAHtml.text.match(/<article class="yc-collection-card"/g) ?? []).length === 2, "page renders published entry cards");
ok(!pageAHtml.text.includes("Secret Draft Headline"), "page excludes draft entries");
const pageAEtag = pageAHtml.etag;

const pageB = await publishPage(`/coll-filter-${stamp}`, "Coll Filter", [
  { id: `collistb${stamp}`, type: "collection-list", version: 1, props: { collectionId: blogId, filterField: "category", filterValue: "tutorial" } },
]);
const pageBHtml = await rawGet(`/s/${siteSlug}/coll-filter-${stamp}`);
ok(Boolean(pageB) && pageBHtml.status === 200 && (pageBHtml.text.match(/<article class="yc-collection-card"/g) ?? []).length === 1 && pageBHtml.text.includes("hello-world-2"), "filterField/filterValue narrows the list");

const pageC = await publishPage(`/coll-size-${stamp}`, "Coll Size", [
  { id: `collistc${stamp}`, type: "collection-list", version: 1, props: { collectionId: blogId, pageSize: 1 } },
]);
const pageCHtml = await rawGet(`/s/${siteSlug}/coll-size-${stamp}`);
ok(Boolean(pageC) && (pageCHtml.text.match(/<article class="yc-collection-card"/g) ?? []).length === 1, "pageSize slices the list");

const pageD = await publishPage(`/coll-unres-${stamp}`, "Coll Unresolved", [
  { id: `collistd${stamp}`, type: "collection-list", version: 1, props: { collectionId: "00000000-0000-0000-0000-000000000000" } },
  { id: `collent${stamp}`, type: "collection-entry", version: 1, props: {} },
]);
const pageDHtml = await rawGet(`/s/${siteSlug}/coll-unres-${stamp}`);
ok(Boolean(pageD) && !pageDHtml.text.includes("yc-collection"), "unresolved refs + entry block render nothing publicly");

/* ------------------------------------ 8. ETag invalidation on publish */

ok((await call(`/sites/${siteId}/collections/${blogId}/entries/${e3Id}/publish`, { method: "POST", token, body: {} })).status === 201, "draft entry E3 published");
const listingAfter = await rawGet(blogPath);
ok(listingAfter.etag !== etag1, "entry publish invalidates listing ETag");
ok((listingAfter.text.match(/<article class="yc-collection-card"/g) ?? []).length === 3 && listingAfter.text.includes("Secret Draft Headline"), "newly published entry appears");
ok((await conditionalStatus(blogPath, listingAfter.etag ?? "")) === 304, "new listing ETag conditional -> 304");
const pageAAfter = await rawGet(`/s/${siteSlug}/coll-demo-${stamp}`);
ok(pageAAfter.etag !== pageAEtag && (pageAAfter.text.match(/<article class="yc-collection-card"/g) ?? []).length === 3, "page ETag tracks referenced collection state");
ok((await rawGet(`${blogPath}/secret-draft`)).status === 200, "newly published entry detail renders");

/* --------------------------------------------------- 9. permissions */

const editorEmail = seedEnv("SEED_EDITOR_EMAIL");
const editorPassword = seedEnv("SEED_EDITOR_PASSWORD");
if (editorEmail && editorPassword) {
  const editorLogin = await call("/auth/login", { method: "POST", body: { email: editorEmail, password: editorPassword } });
  if (editorLogin.status === 200) {
    const editorToken = editorLogin.json.accessToken;
    const editorColl = await call(`/sites/${siteId}/collections`, { method: "POST", token: editorToken, body: { name: `Editor Coll ${stamp}` } });
    ok(editorColl.status === 201, "editor can create collections (collection:write)");
    const editorEntry = await call(`/sites/${siteId}/collections/${editorColl.json.id}/entries`, { method: "POST", token: editorToken, body: { data: {} } });
    ok(editorEntry.status === 201, "editor can create entries");
    const editorPublish = await call(`/sites/${siteId}/collections/${editorColl.json.id}/entries/${editorEntry.json.id}/publish`, { method: "POST", token: editorToken, body: {} });
    ok(editorPublish.status === 403, "editor cannot publish entries (page:publish)", `status ${editorPublish.status}`);
    await call(`/sites/${siteId}/collections/${editorColl.json.id}`, { method: "DELETE", token });
  } else {
    ok(false, "editor login for permission checks");
  }
} else {
  console.log("SKIP editor permission checks (SEED_EDITOR_* not configured)");
}

const outsiderReg = await call("/auth/register", { method: "POST", body: { email: `collections-${stamp}@example.com`, name: "Collections Outsider", password: "Str0ng!Passw0rd-2026" } });
ok(outsiderReg.status === 201, "outsider registered");
if (outsiderReg.json?.accessToken) {
  const outsiderList = await call(`/sites/${siteId}/collections`, { token: outsiderReg.json.accessToken });
  ok(outsiderList.status === 403 || outsiderList.status === 404, "cross-tenant collection list denied", `status ${outsiderList.status}`);
  const outsiderMap = await call(`/sites/${siteId}/collections/render-map`, { token: outsiderReg.json.accessToken });
  ok(outsiderMap.status === 403 || outsiderMap.status === 404, "cross-tenant render-map denied", `status ${outsiderMap.status}`);
}

/* --------------------------------------- 10. reserved slug + cascade */

const reserved = await call(`/sites/${siteId}/pages`, { method: "POST", token, body: { title: "Reserved", slug: "/c/blog" } });
ok(reserved.status === 400 && reserved.json?.error?.code === "RESERVED_SLUG", "page slug /c/ rejected 400", reserved.json?.error?.code);
const startFresh = await call(`/sites/${siteId}/pages/${startPage.json.id}`, { token });
const reservedUpdate = await call(`/sites/${siteId}/pages/${startPage.json.id}`, { method: "PATCH", token, body: { slug: "/c/taken", expectedVersion: startFresh.json?.version } });
ok(reservedUpdate.status === 400 && reservedUpdate.json?.error?.code === "RESERVED_SLUG", "page slug update to /c/ rejected 400", `status ${reservedUpdate.status} code ${reservedUpdate.json?.error?.code ?? ""}`);

const doomed = await call(`/sites/${siteId}/collections`, { method: "POST", token, body: { name: `Doomed ${stamp}`, slug: `doomed-${stamp}` } });
await call(`/sites/${siteId}/collections/${doomed.json.id}/fields`, { method: "PUT", token, body: { fields: [{ fieldKey: "note", type: "text", label: "Note" }], expectedSchemaVersion: doomed.json.schemaVersion } });
const doomedEntry = await call(`/sites/${siteId}/collections/${doomed.json.id}/entries`, { method: "POST", token, body: { data: { note: "bye" } } });
ok((await call(`/sites/${siteId}/collections/${doomed.json.id}`, { method: "DELETE", token })).status === 200, "collection deleted");
ok((await call(`/sites/${siteId}/collections/${doomed.json.id}`, { token })).status === 404, "deleted collection 404s");
ok((await call(`/sites/${siteId}/collections/${doomed.json.id}/entries`, { token })).status === 404, "deleted collection entries 404");
void doomedEntry;

console.log(`\nCOLLECTIONS ${failed === 0 ? "OK" : "FAILED"} (${passed} passed, ${failed} failed)`);
process.exit(failed === 0 ? 0 : 1);
