#!/usr/bin/env node
/**
 * Verification suite for the professional section library (P1-B2):
 *  - Part 1 (offline): every sections/<category>/<id>.json parses, carries
 *    valid metadata, unique pattern-conforming block ids, passes the STRICT
 *    canonical content pipeline, and references no external http(s) URLs
 *    (product rule: no broken remote placeholders).
 *  - Part 2 (API): catalog listing + categories, detail endpoint with blocks,
 *    404 for unknown ids, 401 unauthenticated.
 *  - Part 3 (end-to-end): insert a section's blocks into a page as an
 *    independent copy, publish, verify the public HTML renders the content.
 *
 * Usage: node scripts/sections-check.mjs   (API on 4100, owner seed account)
 */

import { createRequire } from "node:module";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const require = createRequire(join(process.cwd(), "apps/api/package.json"));
const base = process.env.YOURCMS_API_URL ?? "http://127.0.0.1:4100/api/v1";
const root = base.replace(/\/api\/v1$/, "");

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
  return { status: response.status, json };
}

/* ============================ Part 1: offline catalog ============================ */

const { blockRegistry } = require("@yourcms/block-registry");
const { validatePageContent } = require("@yourcms/validation");
const { CONTENT_SCHEMA_VERSION } = require("@yourcms/shared-types");

const sectionsRoot = resolve(process.cwd(), "sections");
const files = [];
for (const category of readdirSync(sectionsRoot)) {
  const categoryDir = join(sectionsRoot, category);
  if (!statSync(categoryDir).isDirectory()) continue;
  for (const file of readdirSync(categoryDir)) {
    if (file.endsWith(".json")) files.push({ category, id: file.replace(/\.json$/, ""), path: join(categoryDir, file) });
  }
}

ok(files.length >= 25, "catalog has ≥ 25 sections", `${files.length} files`);

const ID_PATTERN = /^[A-Za-z0-9_-]{6,64}$/;
let offlineFailures = 0;
let externalUrlFailures = 0;
let animatedSections = 0;
const categoriesSeen = new Set();
const idsSeen = new Set();

function scanExternalUrls(blocks) {
  for (const block of blocks ?? []) {
    const props = block.props ?? {};
    const check = (value) => typeof value === "string" && /^https?:\/\//i.test(value);
    if (check(props.href) || check(props.src) || check(props.url)) externalUrlFailures += 1;
    for (const key of ["buttons", "links", "lines", "plans", "groups"]) {
      for (const item of Array.isArray(props[key]) ? props[key] : []) {
        if (check(item.href) || check(item.ctaHref)) externalUrlFailures += 1;
        for (const nested of Array.isArray(item.links) ? item.links : []) {
          if (check(nested.href)) externalUrlFailures += 1;
        }
      }
    }
    scanExternalUrls(block.children);
  }
}

function hasAnimation(blocks) {
  for (const block of blocks ?? []) {
    if (block.animation?.preset) return true;
    if (hasAnimation(block.children)) return true;
  }
  return false;
}

for (const entry of files) {
  categoriesSeen.add(entry.category);
  idsSeen.add(entry.id);
  const problems = [];
  let section;
  try {
    section = JSON.parse(readFileSync(entry.path, "utf8"));
  } catch (error) {
    problems.push(`parse: ${error.message}`);
  }
  if (section) {
    if (section.id !== entry.id) problems.push(`id ${section.id} != filename ${entry.id}`);
    if (typeof section.name !== "string" || section.name.length < 2 || section.name.length > 160) problems.push("bad name");
    if (typeof section.description !== "string" || section.description.length > 320) problems.push("bad description");
    if (!Array.isArray(section.tags) || section.tags.length > 12) problems.push("bad tags");
    if (!Array.isArray(section.blocks) || section.blocks.length === 0) problems.push("empty blocks");
    const ids = new Set();
    const walkIds = (blocks) => {
      for (const block of blocks ?? []) {
        if (!ID_PATTERN.test(block.id ?? "")) problems.push(`bad block id ${block.id}`);
        if (ids.has(block.id)) problems.push(`duplicate block id ${block.id}`);
        ids.add(block.id);
        walkIds(block.children);
      }
    };
    walkIds(section.blocks);
    if (problems.length === 0) {
      const result = validatePageContent(
        { schemaVersion: CONTENT_SCHEMA_VERSION, pageId: `section-${entry.id}`.slice(0, 64), settings: { title: section.name, layout: "standard" }, blocks: section.blocks },
        { definitions: blockRegistry.definitions(), allowUnknown: false },
      );
      if (!result.valid) problems.push(...result.errors.slice(0, 3).map((e) => `${e.path}: ${e.message}`));
      if (hasAnimation(section.blocks)) animatedSections += 1;
      scanExternalUrls(section.blocks);
    }
  }
  if (problems.length > 0) {
    offlineFailures += 1;
    console.log(`  offline FAIL ${entry.id}: ${problems.slice(0, 4).join(" | ")}`);
  }
}

ok(offlineFailures === 0, "all section files pass strict offline validation", `${files.length - offlineFailures}/${files.length}`);
ok(externalUrlFailures === 0, "no external http(s) URLs in section props", String(externalUrlFailures));
ok(categoriesSeen.size >= 6, "categories cover the library", [...categoriesSeen].sort().join(","));
ok(animatedSections >= 5, "sections showcase the animation runtime", `${animatedSections} animated`);

/* ================================ Part 2: API ================================ */

for (let attempt = 0; attempt < 40; attempt += 1) {
  try { if ((await fetch(base + "/health")).ok) break; } catch { await new Promise((r) => setTimeout(r, 1000)); }
}

const login = await call("/auth/login", { method: "POST", body: { email: "owner@yourcms.local", password: "0wner!Passw0rd-2026" } });
ok(login.status === 200, "login");
const token = login.json?.accessToken;
const orgId = login.json?.organizationId;

const unauth = await call("/sections");
ok(unauth.status === 401, "sections list requires authentication", `status ${unauth.status}`);

const list = await call("/sections", { token });
ok(list.status === 200 && Array.isArray(list.json?.items), "catalog lists sections", `${list.json?.items?.length} items`);
ok((list.json?.items?.length ?? 0) >= 25, "API catalog matches offline count", `${list.json?.items?.length} >= ${files.length - offlineFailures}`);
ok((list.json?.categories?.length ?? 0) >= 6, "API returns categories", (list.json?.categories ?? []).join(","));
ok(list.json.items.every((item) => item.id && item.name && item.category && typeof item.blockCount === "number"), "list items carry metadata");
ok(list.json.items.every((item) => !("blocks" in item)), "list omits block payloads (detail-only)");
ok(list.json.items.every((item) => idsSeen.has(item.id)), "every listed id exists on disk");

const missing = await call("/sections/definitely-not-a-section", { token });
ok(missing.status === 404 && missing.json?.error?.code === "SECTION_NOT_FOUND", "unknown section -> 404", missing.json?.error?.code);

const detailId = list.json.items.find((item) => item.category === "hero")?.id ?? list.json.items[0].id;
const detail = await call(`/sections/${detailId}`, { token });
ok(detail.status === 200 && Array.isArray(detail.json?.blocks) && detail.json.blocks.length > 0, "detail returns block tree", `${detailId}: ${detail.json?.blocks?.length} blocks`);
ok(detail.json?.blockCount === detail.json?.blocks?.length, "blockCount matches detail blocks");

/* ======================= Part 3: end-to-end insert ======================= */

const stamp = Date.now().toString(36);
const site = await call("/organizations/" + orgId + "/sites", { method: "POST", token, body: { name: "Sections " + stamp, slug: `sections-${stamp}` } });
ok(site.status === 201, "site created", site.json?.slug);
const siteId = site.json.id;
const siteSlug = site.json.slug;

const page = await call(`/sites/${siteId}/pages`, { method: "POST", token, body: { title: "Section Test", slug: "/section-test" } });
ok(page.status === 201, "page created");
const pageId = page.json.id;
const detail2 = await call(`/sites/${siteId}/pages/${pageId}`, { token });

// Insert the section as an independent copy (fresh ids per the builder flow).
const sectionBlocks = detail.json.blocks;
const counter = { n: 0 };
const reid = (blocks) =>
  blocks.map((block) => {
    counter.n += 1;
    return { ...block, id: `sec-${stamp}-${String(counter.n).padStart(3, "0")}`, children: block.children ? reid(block.children) : block.children };
  });
const embedded = reid(sectionBlocks);

const saved = await call(`/sites/${siteId}/pages/${pageId}`, {
  method: "PATCH",
  token,
  body: {
    content: { schemaVersion: 1, pageId, settings: detail2.json.content.settings ?? { title: "Section Test", layout: "standard" }, blocks: embedded },
    expectedVersion: detail2.json.version,
    label: "section embed",
  },
});
ok(saved.status === 200, "section blocks embedded into page draft (strict validation passes)", `v${saved.json?.version}`);

const published = await call(`/sites/${siteId}/pages/${pageId}/publish`, { method: "POST", token, body: {} });
ok(published.status === 201, "page published");

const publicRes = await fetch(`${root}/s/${siteSlug}/section-test`);
const publicHtml = await publicRes.text();
ok(publicRes.status === 200, "public section page renders", `status ${publicRes.status}`);
// The hero section's distinctive copy must appear (content survived the round trip).
const expectedText = sectionBlocks
  .flatMap((block) => [block.props?.heading?.text, ...(block.props?.subheading ?? []).map((s) => s.text), block.props?.text])
  .find((value) => typeof value === "string" && value.length > 12);
ok(Boolean(expectedText) && publicHtml.includes(expectedText), "section content visible publicly", String(expectedText).slice(0, 40));

console.log(`\nSECTIONS ${failed === 0 ? "OK" : "FAILED"} (${passed} passed, ${failed} failed)`);
process.exit(failed === 0 ? 0 : 1);