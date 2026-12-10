#!/usr/bin/env node
/**
 * Verification suite for versioned shared website documents (ADR-018):
 * global header / footer / design-token drafts are isolated from the public
 * site until explicitly published, with optimistic locking, revision history
 * and restore. Also covers the new sitemap.xml route, cross-tenant denial,
 * content validation, ETag stability and the legacy /theme endpoint parity.
 *
 * Usage: node scripts/documents-check.mjs   (API on 4100, owner seed account)
 */

import http from "node:http";

const base = process.env.YOURCMS_API_URL ?? "http://127.0.0.1:4100/api/v1";
const root = base.replace(/\/api\/v1$/, "");

async function call(path, { method = "GET", token, body } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text.slice(0, 300) }; }
  return { status: response.status, json, etag: response.headers.get("etag"), contentType: response.headers.get("content-type") };
}

async function publicGet(path, headers = {}) {
  const response = await fetch(root + path, { headers });
  const text = await response.text();
  return { status: response.status, text, etag: response.headers.get("etag"), contentType: response.headers.get("content-type") };
}

/**
 * Conditional GET via raw http: node's fetch (undici) injects
 * `cache-control: no-cache` by default, which per the `fresh` module rules
 * makes the response legitimately not-fresh (200). curl and raw http clients
 * observe the true 304 behaviour.
 */
function conditionalStatus(path, etag) {
  return new Promise((resolve, reject) => {
    const url = new URL(root + path);
    const req = http.request(
      { hostname: url.hostname, port: url.port, path: url.pathname + url.search, method: "GET", headers: { "If-None-Match": etag } },
      (res) => {
        res.resume();
        resolve(res.statusCode);
      },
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

const stamp = Date.now().toString(36);

for (let attempt = 0; attempt < 40; attempt += 1) {
  try { if ((await fetch(base + "/health")).ok) break; } catch { await new Promise((r) => setTimeout(r, 1000)); }
}

// ---------------------------------------------------------------- setup
const login = await call("/auth/login", { method: "POST", body: { email: "owner@yourcms.local", password: "0wner!Passw0rd-2026" } });
ok(login.status === 200, "login");
const token = login.json.accessToken;
const org = login.json.organizationId;

const site = await call("/organizations/" + org + "/sites", { method: "POST", token, body: { name: "Docs Test " + stamp, slug: `docs-${stamp}` } });
ok(site.status === 201, "site created", site.json?.slug);
const siteId = site.json.id;
const siteSlug = site.json.slug;

const install = await call(`/sites/${siteId}/theme/install/atlas`, { method: "POST", token, body: { activate: true } });
ok(install.status === 201, "theme installed", `${install.json?.createdPages?.length ?? 0} pages`);

const pages = await call(`/sites/${siteId}/pages?pageSize=100`, { token });
const home = pages.json.items.find((p) => p.isHomepage || p.slug === "/");
const about = pages.json.items.find((p) => p.slug === "/about");
ok(Boolean(home && about), "homepage + about exist");
ok((await call(`/sites/${siteId}/pages/${home.id}/publish`, { method: "POST", token, body: {} })).status === 201, "homepage published");
ok((await call(`/sites/${siteId}/pages/${about.id}/publish`, { method: "POST", token, body: {} })).status === 201, "about published");

const publicPath = `/s/${siteSlug}`;
const baseline = await publicGet(publicPath);
ok(baseline.status === 200 && baseline.text.includes("<header"), "public site renders with header");

const markerText = `HDRMARK-${stamp}`;
const footerMarker = `FTRMARK-${stamp}`;
function markerBlock(prefix) {
  return { id: `${prefix}${stamp}`, type: "badge", version: 1, props: { text: `${prefix === "markhdr" ? markerText : footerMarker} ${stamp}`, tone: "primary", dot: false } };
}

// ------------------------------------------------- A. header draft isolation
const hdr0 = await call(`/sites/${siteId}/documents/header`, { token });
ok(hdr0.status === 200 && Array.isArray(hdr0.json?.draft?.blocks), "header document draft loads", `v${hdr0.json?.draftVersion}`);
ok(hdr0.json?.hasUnpublishedChanges === false, "header starts published-clean");

const hdrBlocks = [...hdr0.json.draft.blocks, markerBlock("markhdr")];
const hdrSave = await call(`/sites/${siteId}/documents/header`, { method: "PUT", token, body: { draft: { blocks: hdrBlocks }, expectedVersion: hdr0.json.draftVersion, label: "e2e marker" } });
ok(hdrSave.status === 200 && hdrSave.json?.draftVersion === hdr0.json.draftVersion + 1, "header draft saved", `v${hdrSave.json?.draftVersion}`);

const afterDraft = await publicGet(publicPath);
ok(!afterDraft.text.includes(markerText), "public header UNCHANGED by draft save (isolation)");

const hdrDirty = await call(`/sites/${siteId}/documents/header`, { token });
ok(hdrDirty.json?.hasUnpublishedChanges === true, "unpublished-changes flag set");

const hdrPublish = await call(`/sites/${siteId}/documents/header/publish`, { method: "POST", token, body: {} });
ok(hdrPublish.status === 201 || hdrPublish.status === 200, "header published", `publishedVersion v${hdrPublish.json?.publishedVersion}`);

const afterPublish = await publicGet(publicPath);
ok(afterPublish.text.includes(markerText), "public header shows marker after publish");

const stale = await call(`/sites/${siteId}/documents/header`, { method: "PUT", token, body: { draft: { blocks: hdrBlocks }, expectedVersion: hdr0.json.draftVersion } });
ok(stale.status === 409 && stale.json?.error?.code === "VERSION_CONFLICT", "stale header write rejected 409");

// ------------------------------------------- B. header revisions + restore
const revs = await call(`/sites/${siteId}/documents/header/revisions`, { token });
ok(revs.status === 200 && revs.json?.items?.length >= 2, "header revisions recorded", `${revs.json?.items?.length} revisions`);
ok(revs.json.items.every((r) => r.content === undefined), "revision list omits content");
const themeRev = revs.json.items[revs.json.items.length - 1];
ok(themeRev?.changeKind === "theme", "initial theme-default revision exists");

const restore = await call(`/sites/${siteId}/documents/header/revisions/${themeRev.id}/restore`, { method: "POST", token, body: {} });
ok(restore.status === 200 || restore.status === 201, "theme revision restored into draft");
const afterRestore = await publicGet(publicPath);
ok(afterRestore.text.includes(markerText), "restore does NOT touch published output (isolation)");
const hdrRestored = await call(`/sites/${siteId}/documents/header`, { token });
ok(!JSON.stringify(hdrRestored.json?.draft).includes(markerText), "draft reverted to theme default");
await call(`/sites/${siteId}/documents/header/publish`, { method: "POST", token, body: {} });
const afterRepublish = await publicGet(publicPath);
ok(!afterRepublish.text.includes(markerText), "public header back to theme default after republish");

// ------------------------------------------------ C. footer isolation
const ftr0 = await call(`/sites/${siteId}/documents/footer`, { token });
await call(`/sites/${siteId}/documents/footer`, { method: "PUT", token, body: { draft: { blocks: [...ftr0.json.draft.blocks, markerBlock("markftr")] }, expectedVersion: ftr0.json.draftVersion } });
const ftrDraftPublic = await publicGet(publicPath);
ok(!ftrDraftPublic.text.includes(footerMarker), "footer draft isolated from public");
await call(`/sites/${siteId}/documents/footer/publish`, { method: "POST", token, body: {} });
const ftrPublished = await publicGet(publicPath);
ok(ftrPublished.text.includes(footerMarker), "footer marker live after publish");

// --------------------------------------------------- D. styles isolation
const styles0 = await call(`/sites/${siteId}/theme/styles`, { token });
const lightTokens = styles0.json?.tokens?.light;
ok(styles0.status === 200 && Boolean(lightTokens?.colors?.primary), "styles draft loads");
const originalPrimary = lightTokens.colors.primary;
const newPrimary = "#123456";
const stylesDraft = {
  light: { ...lightTokens, colors: { ...lightTokens.colors, primary: newPrimary } },
  dark: { ...(styles0.json.tokens.dark ?? lightTokens), colors: { ...(styles0.json.tokens.dark ?? lightTokens).colors, primary: newPrimary } },
};
const stylesSave = await call(`/sites/${siteId}/documents/styles`, { method: "PUT", token, body: { draft: stylesDraft, expectedVersion: styles0.json.draftVersion } });
ok(stylesSave.status === 200, "styles draft saved", `v${stylesSave.json?.draftVersion}`);
const stylesIsolated = await publicGet(publicPath);
ok(!stylesIsolated.text.includes(newPrimary), "published tokens unchanged by draft (isolation)");
ok(stylesIsolated.text.includes(originalPrimary) || !originalPrimary.startsWith("#"), "original primary still served");
await call(`/sites/${siteId}/documents/styles/publish`, { method: "POST", token, body: {} });
const stylesLive = await publicGet(publicPath);
ok(stylesLive.text.includes(newPrimary), "new primary live after styles publish");

// ------------------------------------------------------------ E. sitemap
const draftPage = await call(`/sites/${siteId}/pages`, { method: "POST", token, body: { title: "Ephemeral Draft", slug: "/ephemeral-draft" } });
ok(draftPage.status === 201, "draft-only page created");
const sitemap = await publicGet(`${publicPath}/sitemap.xml`);
ok(sitemap.status === 200 && (sitemap.contentType ?? "").includes("xml"), "sitemap.xml serves", sitemap.contentType ?? "");
ok(sitemap.text.includes(`<loc>${root.replace("127.0.0.1", "localhost")}/`) || sitemap.text.includes("/s/"), "sitemap lists site URLs");
ok(sitemap.text.includes("/about"), "sitemap includes published about page");
ok(sitemap.text.includes(`docs-${stamp}`), "sitemap URLs are scoped to this site");
ok(!sitemap.text.includes("/ephemeral-draft"), "sitemap excludes unpublished draft page");
ok(!sitemap.text.includes("preview"), "sitemap excludes preview routes");
const robots = await publicGet("/robots.txt");
ok(robots.status === 404, "robots.txt 404s for unresolvable localhost host (unchanged behaviour)");

// ------------------------------------------- F. cross-tenant + validation
const reg = await call("/auth/register", { method: "POST", body: { email: `docs-${stamp}@example.com`, name: "Docs Outsider", password: "Str0ng!Passw0rd-2026" } });
ok(reg.status === 201 && Boolean(reg.json?.accessToken), "outsider registered");
if (reg.json?.accessToken) {
  const outsiderGet = await call(`/sites/${siteId}/documents/header`, { token: reg.json.accessToken });
  ok(outsiderGet.status === 403 || outsiderGet.status === 404, "cross-tenant document read denied", `status ${outsiderGet.status}`);
  const outsiderPut = await call(`/sites/${siteId}/documents/header`, { method: "PUT", token: reg.json.accessToken, body: { draft: { blocks: [] } } });
  ok(outsiderPut.status === 403 || outsiderPut.status === 404, "cross-tenant document write denied", `status ${outsiderPut.status}`);
}
const badBlock = await call(`/sites/${siteId}/documents/header`, { method: "PUT", token, body: { draft: { blocks: [{ id: "notvalid1", type: "no-such-block", version: 1, props: {} }] } } });
ok(badBlock.status === 400, "unknown block type rejected 400", badBlock.json?.error?.code);
const noBlocks = await call(`/sites/${siteId}/documents/header`, { method: "PUT", token, body: { draft: { nope: true } } });
ok(noBlocks.status === 400, "draft without blocks rejected 400", noBlocks.json?.error?.code);
const badTokens = await call(`/sites/${siteId}/documents/styles`, { method: "PUT", token, body: { draft: { light: { colors: { primary: "javascript:alert(1)" } } } } });
ok(badTokens.status === 400, "invalid token set rejected 400", badTokens.json?.error?.code);

// ---------------------------------------------------- G. ETag stability
const etagA = await publicGet(publicPath);
const etagB = await publicGet(publicPath);
ok(Boolean(etagA.etag) && etagA.etag === etagB.etag, "public ETag is stable across fetches", String(etagA.etag).slice(0, 24));
const conditional = await conditionalStatus(publicPath, etagA.etag ?? "");
ok(conditional === 304, "conditional request returns 304", `status ${conditional}`);
await call(`/sites/${siteId}/documents/styles/publish`, { method: "POST", token, body: {} });
const etagC = await publicGet(publicPath);
ok(etagC.etag !== etagA.etag, "publish invalidates the ETag");

// --------------------------------- H. legacy /theme endpoint parity
const slotsPut = await call(`/sites/${siteId}/theme/slots`, { method: "PUT", token, body: { header: hdrBlocks, expectedHeaderVersion: hdrRestored.json?.draftVersion } });
ok(slotsPut.status === 200, "PUT /theme/slots writes draft", JSON.stringify(slotsPut.json).slice(0, 80));
const slotsPublish = await call(`/sites/${siteId}/theme/slots/publish`, { method: "POST", token, body: { slot: "header" } });
ok(slotsPublish.status === 200 || slotsPublish.status === 201, "POST /theme/slots/publish");
const slotsPublic = await publicGet(publicPath);
ok(slotsPublic.text.includes(markerText), "header marker live via /theme/slots publish");
const resetSlots = await call(`/sites/${siteId}/theme/reset-slots`, { method: "POST", token, body: { slot: "header" } });
ok(resetSlots.status === 201, "reset-slots still 201 (theme-check parity)");
const themeState = await call(`/sites/${siteId}/theme`, { token });
ok(!JSON.stringify(themeState.json?.binding?.headerOverride).includes(markerText), "GET /theme headerOverride reflects reset draft");
ok(themeState.json?.binding?.hasUnpublishedChanges?.header === true, "GET /theme reports unpublished header changes");
ok(Boolean(themeState.json?.binding?.headerPublished), "GET /theme exposes published header");
const stylesPut = await call(`/sites/${siteId}/theme/styles`, { method: "PUT", token, body: { tokens: { colors: { primary: "#ff0055" } }, expectedVersion: stylesSave.json?.draftVersion } });
ok(stylesPut.status === 200 && stylesPut.json?.tokens?.light?.colors?.primary === "#ff0055", "PUT /theme/styles merges partial tokens (theme-check parity)");
const stylesPublished = await call(`/sites/${siteId}/theme/styles`, { token });
ok(stylesPublished.json?.publishedTokens?.light?.colors?.primary === newPrimary, "published tokens untouched by draft PUT");

console.log(`\nDOCUMENTS ${failed === 0 ? "OK" : "FAILED"} (${passed} passed, ${failed} failed)`);
process.exit(failed === 0 ? 0 : 1);