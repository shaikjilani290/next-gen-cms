#!/usr/bin/env node
/**
 * Verification suite for the trusted animation runtime (ADR-019):
 *  - platform-owned assets serve same-origin (/animation-runtime.js, vendor
 *    GSAP + ScrollTrigger) with stable ETags and real 304s,
 *  - published pages with animated blocks get the config JSON + defer scripts
 *    injected; pages without animations stay script-free,
 *  - draft previews animate exactly like published pages,
 *  - invalid presets are rejected by content validation,
 *  - collectAnimationConfigs walks nested trees correctly (unit-level).
 *
 * Usage: node scripts/animation-check.mjs   (API on 4100, owner seed account)
 */

import http from "node:http";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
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
  return { status: response.status, json, etag: response.headers.get("etag"), contentType: response.headers.get("content-type") };
}

async function publicGet(path) {
  const response = await fetch(root + path);
  return { status: response.status, text: await response.text(), etag: response.headers.get("etag"), contentType: response.headers.get("content-type") };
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

let passed = 0;
let failed = 0;
function ok(condition, label, detail = "") {
  if (condition) { passed += 1; console.log("PASS " + label + (detail ? ` - ${detail}` : "")); }
  else { failed += 1; console.log("FAIL " + label + (detail ? ` - ${detail}` : "")); process.exitCode = 1; }
}

for (let attempt = 0; attempt < 40; attempt += 1) {
  try { if ((await fetch(base + "/health")).ok) break; } catch { await new Promise((r) => setTimeout(r, 1000)); }
}

/* ------------------------------------------------- 1. trusted asset serving */

const runtime = await publicGet("/animation-runtime.js");
ok(runtime.status === 200 && (runtime.contentType ?? "").includes("javascript"), "animation runtime serves", runtime.contentType ?? "");
ok(runtime.text.includes("YCAnimations") && runtime.text.includes("fade-in") && runtime.text.includes("parallax") && runtime.text.includes("text-reveal"), "runtime contains trusted preset table + API");
ok(Boolean(runtime.etag), "runtime has ETag");
ok((await conditionalStatus("/animation-runtime.js", runtime.etag ?? "")) === 304, "runtime conditional GET -> 304");

const gsapAsset = await publicGet("/vendor/gsap.min.js");
ok(gsapAsset.status === 200 && gsapAsset.text.length > 20000 && /gsap/i.test(gsapAsset.text), "vendor gsap serves", `${gsapAsset.text.length}B`);
const stAsset = await publicGet("/vendor/ScrollTrigger.min.js");
ok(stAsset.status === 200 && stAsset.text.length > 10000 && /ScrollTrigger/i.test(stAsset.text), "vendor ScrollTrigger serves", `${stAsset.text.length}B`);

/* ------------------------------------------- 2. unit: config collection */

const engine = require("../packages/animation-engine/dist/index.js");
const nested = [
  { id: "outerblock1", type: "section", version: 1, props: {}, children: [
    { id: "innerblock2", type: "heading", version: 1, props: {}, animation: { preset: "fade-in", trigger: "on-load" } },
  ] },
  { id: "plainblock3", type: "paragraph", version: 1, props: {} },
];
const configs = engine.collectAnimationConfigs(nested);
ok(Object.keys(configs).length === 1 && configs.innerblock2?.preset === "fade-in", "collectAnimationConfigs walks nested trees", JSON.stringify(configs).slice(0, 80));
ok(engine.hasAnimations(nested) === true && engine.hasAnimations([{ id: "x".repeat(8), type: "paragraph", version: 1, props: {} }]) === false, "hasAnimations true/false");
ok(engine.animationElementId("my block!id") === "yc-myblockid", "element id sanitiser mirrors renderer");
const tags = engine.buildAnimationTags(configs);
ok(tags.includes('id="yc-anim-config"') && tags.includes('src="/vendor/gsap.min.js"') && tags.includes('src="/animation-runtime.js"') && tags.includes("defer"), "buildAnimationTags root-relative + defer order");
ok(!tags.includes("<script>alert") && tags.split("</script>").length >= 4, "tags are structured script blocks");

/* ------------------------------------------------ 3. site + page setup */

const login = await call("/auth/login", { method: "POST", body: { email: "owner@yourcms.local", password: "0wner!Passw0rd-2026" } });
ok(login.status === 200, "login");
const token = login.json.accessToken;
const org = login.json.organizationId;
const stamp = Date.now().toString(36);

const site = await call("/organizations/" + org + "/sites", { method: "POST", token, body: { name: "Anim Test " + stamp, slug: `anim-${stamp}` } });
ok(site.status === 201, "site created", site.json?.slug);
const siteId = site.json.id;
const siteSlug = site.json.slug;

const install = await call(`/sites/${siteId}/theme/install/atlas`, { method: "POST", token, body: { activate: true } });
ok(install.status === 201, "theme installed");

const pages = await call(`/sites/${siteId}/pages?pageSize=100`, { token });
const home = pages.json.items.find((p) => p.isHomepage || p.slug === "/");
ok(Boolean(home), "homepage exists");

// Publish the unanimated baseline first.
await call(`/sites/${siteId}/pages/${home.id}/publish`, { method: "POST", token, body: {} });
const baseline = await publicGet(`/s/${siteSlug}`);
ok(baseline.status === 200 && !baseline.text.includes("yc-anim-config"), "unanimated published page has NO runtime scripts");

/* ------------------------------------ 4. add animations -> injection */

const detail = await call(`/sites/${siteId}/pages/${home.id}`, { token });
ok(detail.status === 200, "homepage draft loads");
const blocks = JSON.parse(JSON.stringify(detail.json.content.blocks ?? []));
let attached = 0;
const attach = (block, animation) => {
  block.animation = animation;
  attached += 1;
};
// Walk depth-first; animate the first two blocks with entrance presets, then
// type-specific ones (stagger grid, hover button) when present.
let sawStaggerTarget = false;
let sawHoverTarget = false;
(function walk(list) {
  for (const block of list) {
    if (attached === 0) attach(block, { preset: "fade-in", trigger: "on-load", duration: 0.6 });
    else if (attached === 1) attach(block, { preset: "slide-up", trigger: "on-scroll", distance: 60, duration: 0.9 });
    else if (!sawStaggerTarget && block.type === "featuregrid") { attach(block, { preset: "stagger", trigger: "on-scroll", stagger: 0.15 }); sawStaggerTarget = true; }
    else if (!sawHoverTarget && block.type === "cta-button") { attach(block, { preset: "zoom-in", trigger: "on-hover" }); sawHoverTarget = true; }
    if (block.children) walk(block.children);
  }
})(blocks);
ok(attached >= 2, "animations attached to blocks", String(attached));

const saved = await call(`/sites/${siteId}/pages/${home.id}`, {
  method: "PATCH",
  token,
  body: { content: { schemaVersion: 1, pageId: home.id, settings: detail.json.content.settings, blocks }, expectedVersion: detail.json.version, label: "animation check" },
});
ok(saved.status === 200, "animated draft saved", `v${saved.json?.version}`);

await call(`/sites/${siteId}/pages/${home.id}/publish`, { method: "POST", token, body: {} });
const animated = await publicGet(`/s/${siteSlug}`);
ok(animated.status === 200, "animated page renders");
ok(animated.text.includes('id="yc-anim-config"'), "public page carries animation config");
ok(animated.text.includes('src="/vendor/gsap.min.js"') && animated.text.includes('src="/vendor/ScrollTrigger.min.js"') && animated.text.includes('src="/animation-runtime.js"'), "defer vendor + runtime script tags injected");
ok(animated.text.includes('data-anim="fade-in"') && animated.text.includes('data-anim-trigger="on-load"'), "data-anim attributes rendered");
ok(animated.text.indexOf("yc-anim-config") < animated.text.indexOf("</body>"), "scripts inject before </body>");

// Config JSON parses and only contains validated presets/triggers.
const configMatch = animated.text.match(/id="yc-anim-config">([^<]+)</);
let configJson = null;
try { configJson = JSON.parse((configMatch?.[1] ?? "").replace(/\\u003c/g, "<").replace(/\\u003e/g, ">").replace(/\\u0026/g, "&")); } catch { configJson = null; }
ok(Boolean(configJson) && Object.keys(configJson).length >= 2, "config JSON parses with entries", String(Object.keys(configJson ?? {}).length));
const allowedPresets = new Set(engine.ANIMATION_PRESETS);
const allowedTriggers = new Set(engine.ANIMATION_TRIGGERS);
ok(
  configJson ? Object.values(configJson).every((c) => allowedPresets.has(c.preset) && (!c.trigger || allowedTriggers.has(c.trigger))) : false,
  "every config entry uses schema-validated preset/trigger",
);

/* ------------------------------------------------ 5. preview parity */

const preview = await call(`/sites/${siteId}/pages/${home.id}/preview-link`, { method: "POST", token, body: { expiresInMinutes: 30 } });
ok(preview.status === 201 && Boolean(preview.json?.url), "preview link created");
if (preview.json?.url) {
  const previewPath = new URL(preview.json.url).pathname;
  const previewPage = await publicGet(previewPath);
  ok(previewPage.status === 200 && previewPage.text.includes("yc-anim-config"), "draft preview animates like published page");
}

/* ------------------------------------------------ 6. validation guards */

// Publishing saves the page entity and @VersionColumn increments on every
// save (DE-2) — re-sync the expected version exactly like the dashboard does.
const freshAfterPublish = await call(`/sites/${siteId}/pages/${home.id}`, { token });
ok(freshAfterPublish.status === 200, "page re-fetched after publish", `v${freshAfterPublish.json?.version}`);

const badBlocks = JSON.parse(JSON.stringify(blocks));
// Find an attached block and corrupt its preset.
(function corrupt(list) {
  for (const block of list) {
    if (block.animation) { block.animation.preset = "explode"; return; }
    if (block.children) corrupt(block.children);
  }
})(badBlocks);
const rejected = await call(`/sites/${siteId}/pages/${home.id}`, {
  method: "PATCH",
  token,
  body: { content: { schemaVersion: 1, pageId: home.id, settings: detail.json.content.settings, blocks: badBlocks }, expectedVersion: freshAfterPublish.json.version },
});
ok(rejected.status === 400, "invalid preset rejected 400", rejected.json?.error?.code ?? String(rejected.status));

// Regression (data loss): a rejected save must never touch stored content or
// the version — invalid content used to silently replace the page with an
// empty document before the normalize() fix.
const intact = await call(`/sites/${siteId}/pages/${home.id}`, { token });
const intactBlocks = intact.json?.content?.blocks ?? [];
ok(intact.status === 200 && intactBlocks.length === blocks.length, "content intact after rejected save", `${intactBlocks.length} blocks`);
ok(intact.json?.version === freshAfterPublish.json.version, "rejected save did not bump version", `v${intact.json?.version}`);

/* --------------------------------------- 7. ETag invalidation on publish */

const etagBefore = animated.etag;
// Re-save + re-publish with a changed animation to prove the snapshot ETag moves.
const tweaked = JSON.parse(JSON.stringify(blocks));
(function tweak(list) {
  for (const block of list) {
    if (block.animation && block.animation.preset === "fade-in") { block.animation.duration = 1.2; return; }
    if (block.children) tweak(block.children);
  }
})(tweaked);
const tweakedSave = await call(`/sites/${siteId}/pages/${home.id}`, {
  method: "PATCH",
  token,
  body: { content: { schemaVersion: 1, pageId: home.id, settings: detail.json.content.settings, blocks: tweaked }, expectedVersion: freshAfterPublish.json.version },
});
ok(tweakedSave.status === 200, "tweaked draft saved", `v${tweakedSave.json?.version}`);
const republishResult = await call(`/sites/${siteId}/pages/${home.id}/publish`, { method: "POST", token, body: {} });
ok(republishResult.status === 201, "republished", `publication v${republishResult.json?.publicationVersion}`);
const republished = await publicGet(`/s/${siteSlug}`);
ok(Boolean(republished.etag) && republished.etag !== etagBefore, "publish changes the stable ETag", String(republished.etag).slice(0, 24));
ok((await conditionalStatus(`/s/${siteSlug}`, republished.etag ?? "")) === 304, "published page conditional GET -> 304");

console.log(`\nANIMATION ${failed === 0 ? "OK" : "FAILED"} (${passed} passed, ${failed} failed)`);
process.exit(failed === 0 ? 0 : 1);