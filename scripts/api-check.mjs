#!/usr/bin/env node
/**
 * Smoke-checks the running API. Node's fetch replaces PowerShell's
 * Invoke-WebRequest, which prompts (and returns empty content) in
 * NonInteractive mode on this host.
 *
 *   node scripts/api-check.mjs
 */
const base = process.env.YOURCMS_API_URL ?? "http://127.0.0.1:4100/api/v1";

async function call(path, { method = "GET", token, body } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: response.status, json };
}

function ok(condition, label, detail = "") {
  const mark = condition ? "PASS" : "FAIL";
  console.log(`${mark} ${label}${detail ? ` - ${detail}` : ""}`);
  if (!condition) process.exitCode = 1;
}

// Wait for readiness: the API binds after Nest finishes mapping routes.
for (let attempt = 0; attempt < 40; attempt += 1) {
  try {
    const response = await fetch(`${base}/health`);
    if (response.ok) break;
  } catch {
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

const login = await call("/auth/login", {
  method: "POST",
  body: { email: "owner@yourcms.local", password: "0wner!Passw0rd-2026" },
});
ok(login.status === 200, "login", String(login.status));
const token = login.json.accessToken;
const organizationId = login.json.organizationId;

const sites = await call(`/organizations/${organizationId}/sites`, { token });
ok(sites.status === 200, "list sites", `${sites.json?.meta?.total} site(s)`);
const site = sites.json.items.find((entry) => entry.slug === "studio") ?? sites.json.items[0];

const content = {
  schemaVersion: 1,
  pageId: "placeholder",
  settings: { title: "Home", layout: "standard" },
  blocks: [
    {
      id: "hero-check0001",
      type: "hero",
      version: 1,
      props: {
        heading: { text: "Welcome" },
        subheading: [],
        background: "gradient",
        height: "lg",
        align: "center",
        buttons: [],
      },
    },
    { id: "paragraph-check0001", type: "paragraph", version: 1, props: { text: "Hello world", lead: true } },
  ],
};

const stamp = Date.now().toString(36);
const created = await call(`/sites/${site.id}/pages`, {
  method: "POST",
  token,
  body: { title: `Smoke ${stamp}`, content, isHomepage: false },
});
ok(created.status === 201, "create page", `${created.json?.slug} v${created.json?.version} ${created.json?.status}`);
const pageId = created.json.id;
ok(created.json.status === "draft" && created.json.isHomepage === false, "new page is a non-home draft");

// The homepage is protected from deletion; every other page deletes cleanly.
const home = await call(`/sites/${site.id}/pages`, {
  method: "POST",
  token,
  body: { title: `Home ${stamp}`, content, isHomepage: true },
});
ok(home.status === 201 && home.json.isHomepage === true, "page can be made the homepage");
const homeDelete = await call(`/sites/${site.id}/pages/${home.json.id}`, { method: "DELETE", token });
ok(homeDelete.status === 400 && homeDelete.json.error?.code === "HOMEPAGE_PROTECTED", "homepage delete protected", String(homeDelete.status));

const fetched = await call(`/sites/${site.id}/pages/${pageId}`, { token });
ok(fetched.status === 200 && fetched.json.content.blocks.length === 2, "page content round-trip", `${fetched.json?.content?.blocks?.length} blocks`);
ok(fetched.json.content.pageId === pageId, "content is bound to the owning page id");

const stale = await call(`/sites/${site.id}/pages/${pageId}`, {
  method: "PATCH",
  token,
  body: { content, expectedVersion: fetched.json.version + 5 },
});
ok(stale.status === 409 && stale.json.error?.code === "VERSION_CONFLICT", "stale write rejected", String(stale.status));

const updated = await call(`/sites/${site.id}/pages/${pageId}`, {
  method: "PATCH",
  token,
  body: { content, expectedVersion: fetched.json.version },
});
ok(updated.status === 200 && updated.json.version === fetched.json.version + 1, "draft saved", `v${updated.json?.version}`);

const published = await call(`/sites/${site.id}/pages/${pageId}/publish`, { method: "POST", token, body: { notes: "smoke" } });
ok(published.status === 201 || published.status === 200, "publish", `v${published.json?.publicationVersion}`);

const revisions = await call(`/sites/${site.id}/pages/${pageId}/revisions`, { token });
ok(revisions.status === 200 && revisions.json.items.length >= 2, "revisions recorded", `${revisions.json?.items?.length} revision(s)`);
ok(revisions.json.items.every((row) => row.content === undefined), "revision list omits content");

const link = await call(`/sites/${site.id}/pages/${pageId}/preview-link`, { method: "POST", token, body: {} });
ok(link.status === 201 || link.status === 200, "preview link", `${link.json?.token?.length} chars`);

const scheduled = await call(`/sites/${site.id}/pages/${pageId}/schedule`, {
  method: "POST",
  token,
  body: { scheduledFor: new Date(Date.now() + 10 * 60_000).toISOString() },
});
ok(scheduled.status === 201 || scheduled.status === 200, "schedule publish", String(scheduled.json?.scheduledFor));

const bad = await call(`/sites/${site.id}/pages`, {
  method: "POST",
  token,
  body: { title: "Bad one", content: { ...content, blocks: [{ id: "evil-check0001", type: "raw-html", version: 1, props: { html: "<b>x</b>" } }] } },
});
ok(bad.status === 400, "unknown block rejected", String(bad.status));

const removed = await call(`/sites/${site.id}/pages/${pageId}`, { method: "DELETE", token });
ok(removed.status === 204, "delete page", String(removed.status));

const gone = await call(`/sites/${site.id}/pages/${pageId}`, { token });
ok(gone.status === 404, "deleted page is gone", String(gone.status));

console.log(process.exitCode ? "SMOKE FAILED" : "SMOKE OK");
