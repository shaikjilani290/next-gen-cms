#!/usr/bin/env node
/**
 * Verification suite for the reusable component system (P1-B2 / ADR-020):
 *  - component CRUD with strict content validation, optimistic locking,
 *    revisions + restore, archive lifecycle
 *  - reference integrity: unknown refs rejected, cycles rejected,
 *    publish-dependency validation on pages AND components
 *  - usage tracking + delete-while-used guard
 *  - linked-instance semantics: public resolves PUBLISHED component content
 *    (follow-latest), drafts never leak, unresolved refs drop safely,
 *    tokened previews resolve drafts (WYSIWYG)
 *  - independent-copy (detach) semantics
 *  - per-instance unique ids for double references (no duplicate DOM ids)
 *  - ETag invalidation on component publish
 *  - cross-tenant denial
 *
 * Usage: node scripts/components-check.mjs   (API on 4100, owner seed account)
 */

import http from "node:http";

const base = process.env.YOURCMS_API_URL ?? "http://127.0.0.1:4100/api/v1";
const root = base.replace(/\/api\/v1$/, "");
const rootUrl = new URL(root);

async function call(path, { method = "GET", token, body } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text.slice(0, 300) }; }
  return { status: response.status, json, etag: response.headers.get("etag") };
}

async function publicGet(path) {
  const response = await fetch(root + path);
  return { status: response.status, text: await response.text(), etag: response.headers.get("etag") };
}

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

let passed = 0;
let failed = 0;
function ok(condition, label, detail = "") {
  if (condition) { passed += 1; console.log("PASS " + label + (detail ? ` - ${detail}` : "")); }
  else { failed += 1; console.log("FAIL " + label + (detail ? ` - ${detail}` : "")); process.exitCode = 1; }
}

for (let attempt = 0; attempt < 40; attempt += 1) {
  try { if ((await fetch(base + "/health")).ok) break; } catch { await new Promise((r) => setTimeout(r, 1000)); }
}

const stamp = Date.now().toString(36);
const login = await call("/auth/login", { method: "POST", body: { email: "owner@yourcms.local", password: "0wner!Passw0rd-2026" } });
ok(login.status === 200, "login");
const token = login.json.accessToken;
const orgId = login.json.organizationId;

/* ------------------------------------------------------------- fixtures */

const site = await call("/organizations/" + orgId + "/sites", { method: "POST", token, body: { name: "Comp Test " + stamp, slug: `comp-${stamp}` } });
ok(site.status === 201, "site created", site.json?.slug);
const siteId = site.json.id;
const siteSlug = site.json.slug;

const heading = (text, level = 2, size = "lg") => ({
  type: "heading", version: 1,
  props: { text, level, align: "left", size, tone: "default", weight: "bold", balance: false, gradient: false, underlineAccent: false },
});
const paragraph = (text) => ({
  type: "paragraph", version: 1,
  props: { text, size: "md", align: "left", tone: "muted", lead: false, maxWidth: "prose", allowMarkdown: false },
});
const ref = (componentId, id) => ({ type: "component-ref", version: 1, props: { componentId }, id });

async function makePage(title, slug, blocks) {
  const created = await call(`/sites/${siteId}/pages`, { method: "POST", token, body: { title, slug } });
  ok(created.status === 201, `page created: ${slug}`);
  const detail = await call(`/sites/${siteId}/pages/${created.json.id}`, { token });
  const saved = await call(`/sites/${siteId}/pages/${created.json.id}`, {
    method: "PATCH", token,
    body: { content: { schemaVersion: 1, pageId: created.json.id, settings: detail.json.content.settings ?? { title, layout: "standard" }, blocks }, expectedVersion: detail.json.version },
  });
  ok(saved.status === 200, `page content set: ${slug}`, `v${saved.json?.version}`);
  return saved.json;
}

/* ------------------------------------------- 1. create + validate component */

const palette = await call("/blocks/palette", { token });
ok(palette.json?.items?.length === 38 && palette.json.items.some((b) => b.type === "component-ref"), "palette exposes component-ref (38 blocks)");

const compA = await call(`/sites/${siteId}/components`, {
  method: "POST", token,
  body: {
    name: `Hero Block ${stamp}`, category: "hero", tags: ["marketing", "hero"],
    description: "Reusable hero with a marker",
    blocks: [
      { id: `cmpa-hero-${stamp}`, type: "section", version: 1, props: { container: "boxed", gap: "md", paddingY: "xl", background: "muted", divider: false, columns: "auto", reverseOnMobile: false },
        children: [
          { id: `cmpa-hd-${stamp}`, ...heading(`COMP-A-V1 ${stamp}`, 1, "xl") },
          { id: `cmpa-tx-${stamp}`, ...paragraph("Component body v1.") },
        ] },
    ],
  },
});
ok(compA.status === 201 && compA.json?.id, "component created (draft)", compA.json?.status + " dv" + compA.json?.draftVersion);
const compAId = compA.json?.id;
ok(Array.isArray(compA.json?.tags) && compA.json.tags.length === 2, "tags persisted");

const badType = await call(`/sites/${siteId}/components`, { method: "POST", token, body: { name: "Bad Type", blocks: [{ id: "badtype00001", type: "not-a-block", version: 1, props: {} }] } });
ok(badType.status === 400 && badType.json?.error?.code === "INVALID_CONTENT", "unknown block type rejected 400", badType.json?.error?.code);

const badProps = await call(`/sites/${siteId}/components`, { method: "POST", token, body: { name: "Bad Props", blocks: [{ id: "badprops0001", type: "heading", version: 1, props: { text: "x", level: 99 } }] } });
ok(badProps.status === 400, "schema-invalid props rejected 400", badProps.json?.error?.code);

const unknownRef = await call(`/sites/${siteId}/components`, { method: "POST", token, body: { name: "Unknown Ref", blocks: [ref("nonexistent0000001", "unkref000001")] } });
ok(unknownRef.status === 400 && unknownRef.json?.error?.code === "COMPONENT_REF_UNKNOWN", "unknown component ref rejected 400", unknownRef.json?.error?.code);

/* ------------------------------------------- 2. cycle detection */

const compB = await call(`/sites/${siteId}/components`, {
  method: "POST", token,
  body: { name: `Cycle B ${stamp}`, blocks: [{ id: `cmpb-hd-${stamp}`, ...heading("B body") }, ref(compAId, `cmpb-ref-${stamp}`)] },
});
ok(compB.status === 201, "component B created (refs A)", compB.json?.status);
const compBId = compB.json?.id;

const cycleBack = await call(`/sites/${siteId}/components/${compAId}`, {
  method: "PATCH", token,
  body: {
    expectedVersion: compA.json.draftVersion,
    blocks: [
      { id: `cmpa-hero-${stamp}`, type: "section", version: 1, props: { container: "boxed", gap: "md", paddingY: "xl", background: "muted", divider: false, columns: "auto", reverseOnMobile: false },
        children: [{ id: `cmpa-hd-${stamp}`, ...heading(`COMP-A-V1 ${stamp}`, 1, "xl") }, ref(compBId, `cmpa-refb-${stamp}`)] },
    ],
  },
});
ok(cycleBack.status === 400 && cycleBack.json?.error?.code === "COMPONENT_CYCLE", "cycle A->B->A rejected 400", cycleBack.json?.error?.code);

/* ------------------------------------------- 3. page insert + publish isolation */

const page1 = await makePage(`Linked ${stamp}`, `/linked-${stamp}`, [ref(compAId, `pg1-ref-${stamp}`)]);

// Component still draft: page publish allowed (ref exists, not archived),
// but PUBLIC output must not contain component draft data.
const pubPage1 = await call(`/sites/${siteId}/pages/${page1.id}/publish`, { method: "POST", token, body: {} });
ok(pubPage1.status === 201, "page with draft-component ref published", `pub v${pubPage1.json?.publicationVersion}`);
let publicHtml = (await publicGet(`/s/${siteSlug}/linked-${stamp}`)).text;
ok(!publicHtml.includes(`COMP-A-V1 ${stamp}`), "draft component content NEVER leaks publicly");
ok(!publicHtml.includes("Component unavailable"), "unresolved refs dropped from public output (safe fallback)");

// Publish the component -> public follows latest published (ADR-020 semantics).
const pubComp = await call(`/sites/${siteId}/components/${compAId}/publish`, { method: "POST", token, body: {} });
ok((pubComp.status === 200 || pubComp.status === 201) && pubComp.json?.status === "published", "component published", `pv${pubComp.json?.publishedVersion}`);
publicHtml = (await publicGet(`/s/${siteSlug}/linked-${stamp}`)).text;
ok(publicHtml.includes(`COMP-A-V1 ${stamp}`), "public resolves published component content (follow-latest)");
ok(/id="yc-c\d+-cmpa-hero-/.test(publicHtml), "hydration rendered component blocks with per-instance ids");

/* ------------------------------------------- 4. draft edit isolation + preview WYSIWYG */

const edited = await call(`/sites/${siteId}/components/${compAId}`, {
  method: "PATCH", token,
  body: {
    expectedVersion: pubComp.json.publishedVersion >= 0 ? (await call(`/sites/${siteId}/components/${compAId}`, { token })).json.draftVersion : 0,
    blocks: [
      { id: `cmpa-hero-${stamp}`, type: "section", version: 1, props: { container: "boxed", gap: "md", paddingY: "xl", background: "muted", divider: false, columns: "auto", reverseOnMobile: false },
        children: [
          { id: `cmpa-hd-${stamp}`, ...heading(`COMP-A-V2 ${stamp}`, 1, "xl") },
          { id: `cmpa-tx-${stamp}`, ...paragraph("Component body v2.") },
        ] },
    ],
  },
});
ok(edited.status === 200 && edited.json?.hasUnpublishedChanges === true, "component draft edited (unpublished changes)", `dv${edited.json?.draftVersion}`);

publicHtml = (await publicGet(`/s/${siteSlug}/linked-${stamp}`)).text;
ok(publicHtml.includes(`COMP-A-V1 ${stamp}`) && !publicHtml.includes(`COMP-A-V2 ${stamp}`), "public unchanged by component draft edit (isolation)");

const previewLink = await call(`/sites/${siteId}/pages/${page1.id}/preview-link`, { method: "POST", token, body: { expiresInMinutes: 30 } });
ok(previewLink.status === 201, "preview link created");
if (previewLink.json?.url) {
  const previewPath = new URL(previewLink.json.url).pathname;
  const previewHtml = (await publicGet(previewPath)).text;
  ok(previewHtml.includes(`COMP-A-V2 ${stamp}`), "tokened preview resolves DRAFT component content (WYSIWYG)");
  ok(previewHtml.toLowerCase().includes("noindex"), "preview stays noindex");
}

// Publish v2 -> public follows.
await call(`/sites/${siteId}/components/${compAId}/publish`, { method: "POST", token, body: {} });
publicHtml = (await publicGet(`/s/${siteSlug}/linked-${stamp}`)).text;
ok(publicHtml.includes(`COMP-A-V2 ${stamp}`) && !publicHtml.includes(`COMP-A-V1 ${stamp}`), "component publish updates public output (documented semantics)");

/* ------------------------------------------- 5. optimistic locking */

const stale = await call(`/sites/${siteId}/components/${compAId}`, { method: "PATCH", token, body: { name: "Stale Name", expectedVersion: 1 } });
ok(stale.status === 409 && stale.json?.error?.code === "VERSION_CONFLICT", "stale component write rejected 409");

/* ------------------------------------------- 6. revisions + restore */

const revs = await call(`/sites/${siteId}/components/${compAId}/revisions`, { token });
ok(revs.status === 200 && revs.json?.items?.length >= 3, "revision history recorded", revs.json?.items?.map((r) => r.changeKind).join(","));
ok(revs.json.items.every((r) => r.content === undefined), "revision list omits content");
const firstRev = revs.json.items[revs.json.items.length - 1];
const restored = await call(`/sites/${siteId}/components/${compAId}/revisions/${firstRev.id}/restore`, { method: "POST", token, body: {} });
ok(restored.status === 200 || restored.status === 201, "revision restored into draft", `status ${restored.status}`);
const restoredDetail = await call(`/sites/${siteId}/components/${compAId}`, { token });
ok(JSON.stringify(restoredDetail.json?.blocks).includes(`COMP-A-V1 ${stamp}`), "draft reverted to restored content");
await call(`/sites/${siteId}/pages/${page1.id}/publish`, { method: "POST", token, body: {} }); // re-sync page version
await call(`/sites/${siteId}/components/${compAId}/publish`, { method: "POST", token, body: {} });
publicHtml = (await publicGet(`/s/${siteSlug}/linked-${stamp}`)).text;
ok(publicHtml.includes(`COMP-A-V1 ${stamp}`), "republished restored revision live on public page");

/* ------------------------------------------- 7. usage tracking + delete guard */

const usage = await call(`/sites/${siteId}/components/${compAId}/usage`, { token });
ok(usage.status === 200 && usage.json?.items?.length > 0, "usage lists referencing locations", `${usage.json?.items?.length} entries`);
ok(usage.json.items.some((u) => u.type === "page" && u.scope === "published"), "usage sees published page reference");

const blockedDelete = await call(`/sites/${siteId}/components/${compAId}`, { method: "DELETE", token });
ok(blockedDelete.status === 409 && blockedDelete.json?.error?.code === "COMPONENT_IN_USE", "delete blocked while in use 409");

/* ------------------------------------------- 8. detach (independent copy) */

const pageDetail = await call(`/sites/${siteId}/pages/${page1.id}`, { token });
const compDetail = await call(`/sites/${siteId}/components/${compAId}`, { token });
// Client-side detach simulation: expand the ref with published content, fresh ids.
const expand = (blocks, tag, used) =>
  blocks.map((block) => {
    let id = `${tag}-${String(block.id).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24)}`;
    let n = 2;
    while (used.has(id)) { id = `${tag}-${n}-${used.size}`; n += 1; }
    used.add(id);
    return { ...block, id, children: block.children ? expand(block.children, tag, used) : undefined };
  });
const detached = pageDetail.json.content.blocks.map((block) => {
  if (block.type !== "component-ref") return block;
  const used = new Set();
  return { ...expand((compDetail.json.publishedBlocks ?? []).filter(Boolean), "dtc", used)[0], id: block.id };
});
const detachSave = await call(`/sites/${siteId}/pages/${page1.id}`, {
  method: "PATCH", token,
  body: { content: { schemaVersion: 1, pageId: page1.id, settings: pageDetail.json.content.settings, blocks: detached }, expectedVersion: pageDetail.json.version, label: "detach" },
});
ok(detachSave.status === 200, "detached copy saved into page", `v${detachSave.json?.version}`);
ok(!JSON.stringify(detachSave.json?.content?.blocks).includes("component-ref"), "page content no longer references the component");

// Change the component again; the detached page must NOT follow.
await call(`/sites/${siteId}/components/${compAId}`, {
  method: "PATCH", token,
  body: { expectedVersion: restoredDetail.json.draftVersion, blocks: compDetail.json.publishedBlocks.map((b) => (b.children ? { ...b, children: b.children.map((c) => (c.type === "heading" ? { ...c, props: { ...c.props, text: `COMP-A-V3 ${stamp}` } } : c)) } : b)) },
});
await call(`/sites/${siteId}/components/${compAId}/publish`, { method: "POST", token, body: {} });
await call(`/sites/${siteId}/pages/${page1.id}/publish`, { method: "POST", token, body: {} });
publicHtml = (await publicGet(`/s/${siteSlug}/linked-${stamp}`)).text;
ok(publicHtml.includes(`COMP-A-V1 ${stamp}`) && !publicHtml.includes(`COMP-A-V3 ${stamp}`), "detached instance independent of component changes");

// Component now unused by page1 draft+published -> still referenced by nothing? usage should drop.
const usageAfter = await call(`/sites/${siteId}/components/${compAId}/usage`, { token });
ok(!usageAfter.json.items.some((u) => u.id === page1.id), "usage no longer lists the detached page");

/* ------------------------------------------- 9. double reference -> unique ids */

const page2 = await makePage(`Double ${stamp}`, `/double-${stamp}`, [ref(compAId, `pg2-refa-${stamp}`), ref(compAId, `pg2-refb-${stamp}`)]);
await call(`/sites/${siteId}/pages/${page2.id}/publish`, { method: "POST", token, body: {} });
const doubleHtml = (await publicGet(`/s/${siteSlug}/double-${stamp}`)).text;
const domIds = [...doubleHtml.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
const dupes = domIds.filter((id, index) => domIds.indexOf(id) !== index);
ok(domIds.length > 0 && dupes.length === 0, "two instances of one component render unique DOM ids", dupes.length ? dupes.slice(0, 3).join(",") : `${domIds.length} ids`);
ok((doubleHtml.match(new RegExp(`COMP-A-V3 ${stamp}`, "g")) ?? []).length === 2, "component content rendered twice");

/* ------------------------------------------- 10. ETag invalidation on component publish */

const etagBefore = (await publicGet(`/s/${siteSlug}/double-${stamp}`)).etag;
await call(`/sites/${siteId}/components/${compAId}`, {
  method: "PATCH", token,
  body: { expectedVersion: (await call(`/sites/${siteId}/components/${compAId}`, { token })).json.draftVersion, name: `Hero Block ${stamp} II` },
});
await call(`/sites/${siteId}/components/${compAId}/publish`, { method: "POST", token, body: {} });
const etagAfter = (await publicGet(`/s/${siteSlug}/double-${stamp}`)).etag;
ok(Boolean(etagBefore) && etagBefore !== etagAfter, "component publish changes the page ETag");
ok((await conditionalStatus(`/s/${siteSlug}/double-${stamp}`, etagAfter ?? "")) === 304, "conditional GET -> 304 after publish");

/* ------------------------------------------- 11. archive lifecycle + publish guards */

const compC = await call(`/sites/${siteId}/components`, {
  method: "POST", token,
  body: { name: `Archive Me ${stamp}`, blocks: [{ id: `cmprc-hd-${stamp}`, ...heading("ARCHIVED MARKER") }] },
});
await call(`/sites/${siteId}/components/${compC.json.id}/publish`, { method: "POST", token, body: {} });
const page3 = await makePage(`Arch ${stamp}`, `/arch-${stamp}`, [ref(compC.json.id, `pg3-ref-${stamp}`)]);
await call(`/sites/${siteId}/pages/${page3.id}/publish`, { method: "POST", token, body: {} });
let archHtml = (await publicGet(`/s/${siteSlug}/arch-${stamp}`)).text;
ok(archHtml.includes("ARCHIVED MARKER"), "published component resolves before archive");

await call(`/sites/${siteId}/components/${compC.json.id}/archive`, { method: "POST", token, body: {} });
archHtml = (await publicGet(`/s/${siteSlug}/arch-${stamp}`)).text;
ok(!archHtml.includes("ARCHIVED MARKER"), "archived component falls back safely in public output");

const republishBlocked = await call(`/sites/${siteId}/pages`, { method: "POST", token, body: { title: "Blocked", slug: `/blocked-${stamp}` } });
const blockedPageId = republishBlocked.json.id;
await call(`/sites/${siteId}/pages/${blockedPageId}`, {
  method: "PATCH", token,
  body: { content: { schemaVersion: 1, pageId: blockedPageId, settings: { title: "Blocked", layout: "standard" }, blocks: [ref(compC.json.id, `pgb-ref-${stamp}`)] }, expectedVersion: 1 },
});
const blockedPublish = await call(`/sites/${siteId}/pages/${blockedPageId}/publish`, { method: "POST", token, body: {} });
ok(blockedPublish.status === 400 && blockedPublish.json?.error?.code === "COMPONENT_REF_ARCHIVED", "page publish rejects archived refs 400", blockedPublish.json?.error?.code);

await call(`/sites/${siteId}/components/${compC.json.id}/unarchive`, { method: "POST", token, body: {} });
const unblocked = await call(`/sites/${siteId}/pages/${blockedPageId}/publish`, { method: "POST", token, body: {} });
ok(unblocked.status === 201, "publish succeeds after unarchive");

/* ------------------------------------------- 12. cross-tenant + permissions */

const outsider = await call("/auth/register", { method: "POST", body: { email: `comp-${stamp}@example.com`, name: "Comp Outsider", password: "Str0ng!Passw0rd-2026" } });
ok(outsider.status === 201, "outsider registered");
if (outsider.json?.accessToken) {
  const denied = await call(`/sites/${siteId}/components/${compAId}`, { token: outsider.json.accessToken });
  ok(denied.status === 403 || denied.status === 404, "cross-tenant component access denied", `status ${denied.status}`);
  const deniedList = await call(`/sites/${siteId}/components`, { token: outsider.json.accessToken });
  ok(deniedList.status === 403 || deniedList.status === 404, "cross-tenant component list denied", `status ${deniedList.status}`);
}
const editor = await call("/auth/login", { method: "POST", body: { email: "editor@yourcms.local", password: process.env.SEED_EDITOR_PASSWORD ?? "Ed1t0r!Passw0rd-2026" } });
if (editor.json?.accessToken) {
  const editorPub = await call(`/sites/${siteId}/components/${compAId}/publish`, { method: "POST", token: editor.json.accessToken, body: {} });
  ok(editorPub.status === 403, "editor cannot publish components (page:publish required)", `status ${editorPub.status}`);
}

/* ------------------------------------------- 13. cleanup: delete unused component */

const compDel = await call(`/sites/${siteId}/components/${compB.json.id ?? compBId}`, { method: "DELETE", token });
ok(compDel.status === 200 || compDel.status === 409, "component B delete respects usage guard", `status ${compDel.status}`);

console.log(`\nCOMPONENTS ${failed === 0 ? "OK" : "FAILED"} (${passed} passed, ${failed} failed)`);
process.exit(failed === 0 ? 0 : 1);