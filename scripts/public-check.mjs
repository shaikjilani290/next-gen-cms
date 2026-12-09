const base = "http://127.0.0.1:4100";
const api = base + "/api/v1";
async function call(path, { method = "GET", token, body } = {}) {
  const response = await fetch(api + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await response.text();
  let json = null; try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text.slice(0, 200) }; }
  return { status: response.status, json };
}
let failures = 0;
const ok = (c, label, detail = "") => { console.log((c ? "PASS " : "FAIL ") + label + (detail ? " - " + detail : "")); if (!c) failures += 1; };
for (let i = 0; i < 40; i += 1) { try { if ((await fetch(api + "/health")).ok) break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }

const login = await call("/auth/login", { method: "POST", body: { email: "owner@yourcms.local", password: "0wner!Passw0rd-2026" } });
const token = login.json.accessToken;
const org = login.json.organizationId;
const site = (await call("/organizations/" + org + "/sites", { method: "POST", token, body: { name: "Public Test " + Date.now().toString(36) } })).json;
ok(Boolean(site.id), "site created", site.slug);

const install = await call("/sites/" + site.id + "/theme/install/atlas", { method: "POST", token, body: { activate: true } });
ok(install.status === 201, "theme installed");

// Not published yet: public URL must 404 (no leaking of drafts).
const draft = await fetch(base + "/s/" + site.slug);
ok(draft.status === 404, "unpublished site is not public", String(draft.status));

const pages = (await call("/sites/" + site.id + "/pages", { token })).json.items;
const published = [];
for (const page of pages) {
  const r = await call("/sites/" + site.id + "/pages/" + page.id + "/publish", { method: "POST", token, body: {} });
  published.push(page.slug + ":" + r.status);
}
ok(published.every((p) => p.endsWith(":201") || p.endsWith(":200")), "all pages published", published.join(" "));

const home = await fetch(base + "/s/" + site.slug);
const homeHtml = await home.text();
ok(home.status === 200, "public homepage renders", String(home.status));
ok(homeHtml.startsWith("<!doctype html>"), "homepage is a real document");
ok(homeHtml.includes("<header") && homeHtml.includes("<main") && homeHtml.includes("<footer"), "semantic landmarks");
ok(homeHtml.includes('<html lang="en">'), "lang attribute present");
ok(/<title>[^<]+<\/title>/.test(homeHtml), "title present", (homeHtml.match(/<title>[^<]*<\/title>/) || [""])[0]);
ok(!/localhost:4000/.test(homeHtml), "no foreign-origin URLs");
const contentType = home.headers.get("content-type") || "";
ok(contentType.includes("text/html"), "content-type html", contentType);

const about = await fetch(base + "/s/" + site.slug + "/about");
ok(about.status === 200, "sub-page renders", String(about.status));

const missing = await fetch(base + "/s/" + site.slug + "/does-not-exist");
ok(missing.status === 404, "unknown page 404s", String(missing.status));

const robots = await fetch(base + "/robots.txt", { headers: { "x-forwarded-host": "localhost" } });
ok(robots.status === 404 || robots.status === 200, "robots.txt responds cleanly", String(robots.status));

const unknownHost = await fetch(base + "/", { headers: { "x-forwarded-host": "nobody.example.com" } });
ok(unknownHost.status === 404, "unknown host 404s", String(unknownHost.status));

const preview = await call("/sites/" + site.id + "/pages/" + pages[0].id + "/preview-link", { method: "POST", token, body: { expiresInMinutes: 60 } });
ok(preview.status === 201 && preview.json.url, "preview link created", preview.json?.url ? "ok" : JSON.stringify(preview.json).slice(0, 150));
if (preview.json?.url) {
  const url = new URL(preview.json.url);
  const path = preview.json.url.replace(/^https?:\/\/[^/]+/, "");
  const rendered = await fetch(base + path);
  const html = await rendered.text();
  ok(rendered.status === 200 && html.includes("noindex"), "preview renders as noindex", String(rendered.status));
  const root = await fetch(base + path.replace(/\/[^/]+\/[^/]+$/, "") + "/" + path.split("/").slice(-1)[0]);
  void root; void url;
}

console.log(failures ? "PUBLIC FAILED (" + failures + ")" : "PUBLIC OK");
process.exitCode = failures ? 1 : 0;
