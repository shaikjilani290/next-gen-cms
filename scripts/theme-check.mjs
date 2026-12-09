const base = process.env.YOURCMS_API_URL ?? "http://127.0.0.1:4100/api/v1";
async function call(path, { method = "GET", token, body } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text.slice(0, 300) }; }
  return { status: response.status, json };
}
function ok(condition, label, detail = "") {
  console.log((condition ? "PASS " : "FAIL ") + label + (detail ? " - " + detail : ""));
  if (!condition) process.exitCode = 1;
}
for (let attempt = 0; attempt < 40; attempt += 1) {
  try { if ((await fetch(base + "/health")).ok) break; } catch { await new Promise((r) => setTimeout(r, 1000)); }
}
const login = await call("/auth/login", { method: "POST", body: { email: "owner@yourcms.local", password: "0wner!Passw0rd-2026" } });
ok(login.status === 200, "login");
const token = login.json.accessToken;
const org = login.json.organizationId;

const gallery = await call("/themes", { token });
ok(gallery.status === 200 && gallery.json.items.length >= 1, "theme gallery", gallery.json?.items?.map((t) => t.slug).join(","));

const detail = await call("/themes/atlas", { token });
ok(detail.status === 200 && detail.json.preview.pages.length >= 5, "theme detail + preview", detail.json?.preview?.pages?.length + " pages");

const sites = await call("/organizations/" + org + "/sites", { token });
const existingSite = sites.json.items[0];

const fresh = await call("/organizations/" + org + "/sites", { method: "POST", token, body: { name: "Theme Test " + Date.now().toString(36) } });
ok(fresh.status === 201, "new site for theme install", fresh.json?.slug);
const siteId = fresh.json.id;

const installed = await call("/sites/" + siteId + "/theme/install/atlas", { method: "POST", token, body: { activate: true } });
ok(installed.status === 201, "install theme", JSON.stringify(installed.json).slice(0, 200));

const pages = await call("/sites/" + siteId + "/pages", { token });
ok(pages.status === 200 && pages.json.meta.total >= 5, "theme created pages", pages.json?.meta?.total + " pages");
const home = pages.json.items.find((p) => p.isHomepage);
ok(Boolean(home) && home.slug === "/", "homepage created from theme", home?.slug);

const first = pages.json.items[0];
const full = await call("/sites/" + siteId + "/pages/" + first.id, { token });
const blockCount = (function count(blocks) { return blocks.reduce((total, block) => total + 1 + count(block.children || []), 0); })(full.json.content.blocks);
ok(blockCount >= 3, "page has real blocks", blockCount + " blocks");

const again = await call("/sites/" + siteId + "/theme/install/atlas", { method: "POST", token, body: { activate: true } });
ok(again.status === 201 && again.json.createdPages.length === 0, "re-install creates no duplicates", JSON.stringify(again.json.createdPages));

const state = await call("/sites/" + siteId + "/theme", { token });
ok(state.status === 200 && state.json.binding?.headerOverride?.blocks?.length > 0, "header tree stored", String(state.json?.binding?.headerOverride?.blocks?.length));
ok(state.json.styles?.tokens?.light, "design tokens stored");

const styles = await call("/sites/" + siteId + "/theme/styles", { method: "PUT", token, body: { tokens: { colors: { primary: "#ff0055" } } } });
ok(styles.status === 200, "tokens updated", styles.json?.tokens?.light?.colors?.primary);

const reset = await call("/sites/" + siteId + "/theme/reset-slots", { method: "POST", token, body: { slot: "header" } });
ok(reset.status === 201, "header restored from theme");

const unknown = await call("/sites/" + siteId + "/theme/install/nope", { method: "POST", token, body: {} });
ok(unknown.status === 404, "unknown theme rejected", String(unknown.status));

console.log(process.exitCode ? "THEMES FAILED" : "THEMES OK");
