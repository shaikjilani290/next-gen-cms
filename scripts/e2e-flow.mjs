#!/usr/bin/env node
/**
 * End-to-end acceptance flow for the core creation-to-publication vertical
 * slice, exercising the real API exactly like the dashboard does:
 *
 *   register/login -> create site -> install theme -> edit draft ->
 *   preview (draft visible, noindex) -> publish -> public site shows it ->
 *   edit draft again -> published output stays unchanged -> unpublished
 *   pages 404 publicly.
 *
 * Usage: node scripts/e2e-flow.mjs   (API on 4100, owner seed credentials)
 */

const BASE = process.env.E2E_API_URL ?? "http://127.0.0.1:4100";
const API = `${BASE}/api/v1`;
const OWNER = {
  email: process.env.SEED_OWNER_EMAIL ?? "owner@yourcms.local",
  password: process.env.SEED_OWNER_PASSWORD ?? "0wner!Passw0rd-2026",
};

let passed = 0;
let failed = 0;

function check(name, condition, detail = "") {
  if (condition) {
    passed += 1;
    console.log(`PASS ${name}${detail ? ` - ${detail}` : ""}`);
  } else {
    failed += 1;
    console.log(`FAIL ${name}${detail ? ` - ${detail}` : ""}`);
  }
}

async function req(method, path, body, token) {
  const headers = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetch(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: response.status, json };
}

(async () => {
  const stamp = Date.now().toString(36);
  const siteSlug = `e2e-${stamp}`;

  // 1. Authentication.
  const login = await req("POST", "/auth/login", { email: OWNER.email, password: OWNER.password });
  check("login", login.status === 200 && Boolean(login.json?.accessToken));
  const token = login.json?.accessToken;
  const orgId = login.json?.organizationId;
  check("organization present", Boolean(orgId));

  // 2. Create a website.
  const site = await req("POST", `/organizations/${orgId}/sites`, { name: `E2E ${stamp}`, slug: siteSlug, category: "business" }, token);
  check("site created", site.status === 201, site.json?.slug ?? JSON.stringify(site.json)?.slice(0, 120));
  const siteId = site.json?.id;

  // 3. Install + activate a theme (generates pages).
  const install = await req("POST", `/sites/${siteId}/theme/install/atlas`, { activate: true }, token);
  check("theme installed", install.status === 201, `${(install.json?.createdPages ?? []).length} pages`);
  const createdPages = install.json?.createdPages ?? [];
  check("theme generated homepage", createdPages.includes("/"));

  // 4. List pages and load the homepage draft.
  const pages = await req("GET", `/sites/${siteId}/pages?pageSize=100`, undefined, token);
  check("pages listed", pages.status === 200 && pages.json?.items?.length >= 7, `${pages.json?.items?.length ?? 0} pages`);
  const home = pages.json.items.find((p) => p.isHomepage || p.slug === "/");
  check("homepage found", Boolean(home));
  const detail = await req("GET", `/sites/${siteId}/pages/${home.id}`, undefined, token);
  check("homepage draft loads with content", detail.status === 200 && Array.isArray(detail.json?.content?.blocks), `${detail.json?.content?.blocks?.length ?? 0} blocks, v${detail.json?.version}`);
  const baseVersion = detail.json.version;

  // 5. Edit the draft: append a heading block (simulates builder save).
  const marker = `E2E marker ${stamp}`;
  const content = {
    schemaVersion: 1,
    pageId: home.id,
    settings: detail.json.content.settings ?? { title: home.title, layout: "standard" },
    blocks: [
      ...detail.json.content.blocks,
      { id: `e2eheading${stamp}`, type: "heading", version: 1, props: { text: marker, level: 2, align: "center", size: "lg" } },
    ],
  };
  const saved = await req("PATCH", `/sites/${siteId}/pages/${home.id}`, { content, expectedVersion: baseVersion, label: "e2e draft edit" }, token);
  check("draft saved", saved.status === 200 && saved.json?.version === baseVersion + 1, `v${saved.json?.version}`);

  // 6. Stale writes are rejected (optimistic concurrency).
  const stale = await req("PATCH", `/sites/${siteId}/pages/${home.id}`, { content, expectedVersion: baseVersion }, token);
  check("stale write rejected", stale.status === 409, `code ${stale.json?.error?.code ?? stale.status}`);

  // 7. Preview shows the draft, marked noindex.
  const preview = await req("POST", `/sites/${siteId}/pages/${home.id}/preview-link`, { expiresInMinutes: 30 }, token);
  check("preview link created", preview.status === 201 && Boolean(preview.json?.url), preview.json?.url ? new URL(preview.json.url).pathname.slice(0, 30) : "");
  const previewPage = await fetch(preview.json.url);
  const previewHtml = await previewPage.text();
  check("preview renders 200", previewPage.status === 200);
  check("preview shows draft marker", previewHtml.includes(marker));
  check("preview is noindex", /noindex/i.test(previewHtml));

  // 8. Publish; the site becomes publicly servable.
  const publish = await req("POST", `/sites/${siteId}/pages/${home.id}/publish`, {}, token);
  check("page published", publish.status === 201, `publication v${publish.json?.publicationVersion}`);

  // Publishing saves the page entity and the @VersionColumn increments on
  // every save — the editor re-syncs its expectedVersion, and so must this
  // flow, exactly like the dashboard toolbar does.
  const afterPublish = await req("GET", `/sites/${siteId}/pages/${home.id}`, undefined, token);
  check("version re-synced after publish", afterPublish.json?.version === saved.json.version + 1, `v${afterPublish.json?.version}`);

  const publicUrl = `${BASE}/s/${siteSlug}`;
  const publicPage = await fetch(publicUrl);
  const publicHtml = await publicPage.text();
  check("public homepage renders", publicPage.status === 200);
  check("public shows marker", publicHtml.includes(marker));
  check("public is indexable", !/noindex/i.test(publicHtml));
  check("semantic landmarks", publicHtml.includes("<header") && publicHtml.includes("<main") && publicHtml.includes("lang="));

  // 9. Sub-page renders from the theme.
  const about = pages.json.items.find((p) => p.slug === "/about");
  await req("POST", `/sites/${siteId}/pages/${about.id}/publish`, {}, token);
  const aboutPage = await fetch(`${publicUrl}/about`);
  check("public sub-page renders", aboutPage.status === 200);

  // 10. Edit the draft again; published output must NOT change.
  const marker2 = `E2E second edit ${stamp}`;
  const edited = {
    ...content,
    expectedVersion: undefined,
    blocks: content.blocks.map((b) => (b.id === `e2eheading${stamp}` ? { ...b, props: { ...b.props, text: marker2 } } : b)),
  };
  const saved2 = await req("PATCH", `/sites/${siteId}/pages/${home.id}`, { content: edited, expectedVersion: afterPublish.json.version, label: "e2e second edit" }, token);
  check("second draft save", saved2.status === 200 && saved2.json?.version !== undefined, saved2.status === 200 ? `v${saved2.json?.version}` : JSON.stringify(saved2.json)?.slice(0, 300));
  const publicAfter = await (await fetch(publicUrl)).text();
  check("published output unchanged after draft edit", publicAfter.includes(marker) && !publicAfter.includes(marker2));

  // 11. Restore a revision (the pre-edit snapshot).
  const revisions = await req("GET", `/sites/${siteId}/pages/${home.id}/revisions`, undefined, token);
  check("revisions recorded", revisions.status === 200 && revisions.json?.items?.length >= 2, `${revisions.json?.items?.length ?? 0} revisions`);
  const oldest = revisions.json.items[revisions.json.items.length - 1];
  const restored = await req("POST", `/sites/${siteId}/pages/${home.id}/revisions/${oldest.id}/restore`, {}, token);
  check("revision restored", restored.status === 201 || restored.status === 200, `v${restored.json?.version}`);
  const restoredHtml = await (await fetch(preview.json.url)).text();
  check("restored draft lacks second marker", !restoredHtml.includes(marker2));

  // 12. Unpublished pages are not publicly visible.
  const fresh = await req("POST", `/sites/${siteId}/pages`, { title: "Unpublished", slug: "/unpublished-page" }, token);
  check("new page created", fresh.status === 201);
  const freshPublic = await fetch(`${publicUrl}/unpublished-page`);
  check("unpublished page 404s publicly", freshPublic.status === 404);

  // 13. Tenant isolation: another user cannot read this site's pages.
  const reg = await req("POST", "/auth/register", { email: `e2e-${stamp}@example.com`, name: "E2E Outsider", password: "Str0ng!Passw0rd-2026" });
  check("second account registered", reg.status === 201, reg.json?.error?.code ?? "");
  if (reg.json?.accessToken) {
    const outsider = await req("GET", `/sites/${siteId}/pages`, undefined, reg.json.accessToken);
    check("cross-tenant page access denied", outsider.status === 403 || outsider.status === 404, `status ${outsider.status}`);
  }

  console.log(`\nE2E ${failed === 0 ? "OK" : "FAILED"} (${passed} passed, ${failed} failed)`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((error) => {
  console.error("E2E crashed:", error);
  process.exit(1);
});