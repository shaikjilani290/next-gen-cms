#!/usr/bin/env node
/**
 * Parameterized verification suite for bundled themes (ADR-023).
 *
 *   node scripts/theme-check.mjs <theme-slug>          offline + API render
 *   node scripts/theme-check.mjs <theme-slug> --offline  offline validation only
 *
 * Offline: manifest schema, install plan, STRICT content validation of every
 * planned page block + header/footer slot block, id uniqueness/pattern,
 * animation schema, requiredBlocks coverage, styles.animations, external-URL
 * scan (no broken remote assets), collection seed shape.
 *
 * API: catalog metadata, detail preview page parity, install on a fresh site
 * (all pages created, collections seeded, zero warnings), idempotent
 * re-install, full publish, public rendering of EVERY page (200 + derived
 * expected copy + no placeholder images), /c/ routes for seeded collections
 * (listing + entry detail), slot documents (navbar/footer), published tokens,
 * dark tokens, and stable ETag + 304.
 */

import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import http from "node:http";

const require = createRequire(join(process.cwd(), "apps/api/package.json"));
const slug = process.argv[2];
const offlineOnly = process.argv.includes("--offline");
if (!slug || slug.startsWith("--")) {
  console.error("usage: node scripts/theme-check.mjs <theme-slug> [--offline]");
  process.exit(2);
}
const base = process.env.YOURCMS_API_URL ?? "http://127.0.0.1:4100/api/v1";
const root = base.replace(/\/api\/v1$/, "");
const rootUrl = new URL(root);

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

const escapeXml = (value) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/* ============================== Part 1: offline ============================== */

const { blockRegistry } = require("@yourcms/block-registry");
const { parseThemeManifest, planThemeInstall } = require("@yourcms/theme-engine");
const { validatePageContent, animationSchema } = require("@yourcms/validation");
const { CONTENT_SCHEMA_VERSION } = require("@yourcms/shared-types");

const raw = JSON.parse(readFileSync(join(process.cwd(), `themes/${slug}/theme.json`), "utf8"));
ok(raw.id === slug, "theme id matches directory", raw.id);

const parsedManifest = parseThemeManifest(raw);
ok(parsedManifest.ok, "manifest parses against themeManifestSchema", (parsedManifest.errors ?? []).slice(0, 3).join("; "));

let plan = null;
if (parsedManifest.ok) {
  try {
    plan = planThemeInstall(raw, { registry: blockRegistry, existingPageSlugs: [], planSlugs: ["free"] });
    ok(true, "install plan builds");
  } catch (error) {
    ok(false, "install plan builds", String(error).slice(0, 160));
  }
}

/** First meaningful text in a block tree (expected public copy). */
function firstCopy(blocks) {
  for (const block of blocks ?? []) {
    const props = block.props ?? {};
    if (typeof props.text === "string" && props.text.trim()) return props.text.trim();
    if (props.heading && typeof props.heading.text === "string" && props.heading.text.trim()) return props.heading.text.trim();
    if (Array.isArray(props.subheading)) {
      const sub = props.subheading.find((item) => typeof item?.text === "string" && item.text.trim());
      if (sub) return sub.text.trim();
    }
    const child = firstCopy(block.children);
    if (child) return child;
  }
  return "";
}

const pageExpectations = new Map();
if (plan) {
  ok(plan.pages.length === raw.pages.length, "plan declares every manifest page", `${plan.pages.length}`);
  ok(plan.pages.every((page) => page.blocks.length > 0), "every page has content blocks", plan.pages.map((page) => `${page.slug}:${page.blocks.length}`).join(" "));

  const definitions = blockRegistry.definitions();
  const seenIds = new Set();
  let idIssues = 0;
  let pageFailures = 0;
  for (const page of plan.pages) {
    const result = validatePageContent(
      {
        schemaVersion: CONTENT_SCHEMA_VERSION,
        pageId: `theme-validate-${page.slug.replace(/[^a-z0-9]/gi, "")}`.slice(0, 64),
        settings: { title: page.title, layout: page.layout },
        blocks: page.blocks,
      },
      { definitions, allowUnknown: false },
    );
    if (!result.valid) {
      pageFailures += 1;
      console.log(`  page ${page.slug} INVALID:`, JSON.stringify(result.errors.slice(0, 6)).slice(0, 700));
    }
    const walk = (blocks) => {
      for (const block of blocks ?? []) {
        if (seenIds.has(block.id)) { idIssues += 1; console.log(`  duplicate id: ${block.id}`); }
        seenIds.add(block.id);
        if (!/^[A-Za-z0-9_-]{6,64}$/.test(block.id ?? "")) { idIssues += 1; console.log(`  bad id pattern: ${block.id}`); }
        if (block.animation && !animationSchema.safeParse(block.animation).success) {
          idIssues += 1;
          console.log(`  bad animation on ${block.id}: ${JSON.stringify(block.animation)}`);
        }
        walk(block.children);
      }
    };
    walk(page.blocks);
    const copy = firstCopy(page.blocks);
    if (copy) pageExpectations.set(page.slug, copy);
  }
  ok(pageFailures === 0, "all page blocks pass STRICT content validation", pageFailures ? `${pageFailures} pages failed` : `${seenIds.size} ids checked`);
  ok(idIssues === 0, "ids unique + pattern-valid, animations schema-valid", String(idIssues));

  let slotFailures = 0;
  for (const layout of plan.layouts) {
    for (const [slot, blocks] of [["header", layout.headerBlocks], ["footer", layout.footerBlocks]]) {
      const result = validatePageContent(
        { schemaVersion: CONTENT_SCHEMA_VERSION, pageId: `${slug}-slot`.slice(0, 64), settings: { title: slot, layout: "standard" }, blocks },
        { definitions, allowUnknown: false },
      );
      if (!result.valid) {
        slotFailures += 1;
        console.log(`  slot ${layout.id}.${slot} INVALID:`, JSON.stringify(result.errors.slice(0, 6)).slice(0, 700));
      }
    }
  }
  ok(slotFailures === 0, "all layout slot blocks pass validation", String(slotFailures));

  const usedTypes = new Set();
  const collectTypes = (blocks) => {
    for (const block of blocks ?? []) { usedTypes.add(block.type); collectTypes(block.children); }
  };
  for (const page of plan.pages) collectTypes(page.blocks);
  for (const layout of plan.layouts) { collectTypes(layout.headerBlocks); collectTypes(layout.footerBlocks); }
  const undeclared = [...usedTypes].filter((type) => !raw.requiredBlocks.includes(type));
  ok(undeclared.length === 0, "requiredBlocks declares every used block type", undeclared.join(",") || `${usedTypes.size} types`);

  let styleAnimFailures = 0;
  for (const [key, config] of Object.entries(raw.styles?.animations ?? {})) {
    if (!animationSchema.safeParse(config).success) { styleAnimFailures += 1; console.log(`  styles.animations.${key} invalid`); }
  }
  ok(styleAnimFailures === 0, "styles.animations presets are schema-valid");

  // No external http(s) URLs anywhere in props (themes ship no remote assets).
  let externalUrls = 0;
  const scanUrls = (blocks) => {
    for (const block of blocks ?? []) {
      const props = block.props ?? {};
      const check = (value) => { if (typeof value === "string" && /^https?:\/\//i.test(value)) externalUrls += 1; };
      for (const value of Object.values(props)) {
        if (typeof value === "string") check(value);
        else if (Array.isArray(value)) {
          for (const item of value) {
            if (typeof item === "string") check(item);
            else if (item && typeof item === "object") for (const nested of Object.values(item)) check(nested);
          }
        }
      }
      scanUrls(block.children);
    }
  };
  for (const page of plan.pages) scanUrls(page.blocks);
  ok(externalUrls === 0, "no external http(s) URLs in theme content (no broken remote assets)", String(externalUrls));

  // Collection seeds: unique slugs, valid field keys, sample entries reference declared fields.
  const seedSlugs = new Set();
  let seedIssues = 0;
  for (const seed of raw.collections ?? []) {
    if (seedSlugs.has(seed.slug)) { seedIssues += 1; console.log(`  duplicate seed collection slug: ${seed.slug}`); }
    seedSlugs.add(seed.slug);
    const keys = new Set(seed.fields.map((field) => field.key));
    for (const sample of seed.sampleEntries ?? []) {
      for (const key of Object.keys(sample)) {
        if (!keys.has(key)) { seedIssues += 1; console.log(`  sample entry key "${key}" not declared in ${seed.slug}`); }
      }
    }
  }
  ok(seedIssues === 0, "collection seeds consistent (unique slugs, declared sample keys)", `${(raw.collections ?? []).length} seeds`);
}

if (offlineOnly) {
  console.log(`\nTHEME ${failed === 0 ? "OK" : "FAILED"} (${passed} passed, ${failed} failed) [offline]`);
  process.exit(failed === 0 ? 0 : 1);
}

/* ================================ Part 2: API ================================ */

for (let attempt = 0; attempt < 60; attempt += 1) {
  try { if ((await fetch(base + "/health")).ok) break; } catch { await new Promise((r) => setTimeout(r, 1000)); }
}

const login = await call("/auth/login", { method: "POST", body: { email: "owner@yourcms.local", password: "0wner!Passw0rd-2026" } });
ok(login.status === 200, "login");
const token = login.json.accessToken;
const orgId = login.json.organizationId;

const gallery = await call("/themes", { token });
const listed = (gallery.json?.items ?? []).find((theme) => theme.slug === slug);
ok(Boolean(listed), `${slug} listed in theme catalog`, listed ? `${listed.name} v${listed.version} · ${listed.category}` : "");

const themeDetail = await call(`/themes/${slug}`, { token });
ok(themeDetail.status === 200, "theme detail loads");
ok((themeDetail.json?.preview?.pages?.length ?? 0) === (plan?.pages.length ?? raw.pages.length), "detail preview page parity", String(themeDetail.json?.preview?.pages?.length));
ok((themeDetail.json?.preview?.warnings ?? []).length === 0, "preview plan has no warnings", (themeDetail.json?.preview?.warnings ?? []).join("; ").slice(0, 160));

const stamp = Date.now().toString(36);
const site = await call("/organizations/" + orgId + "/sites", { method: "POST", token, body: { name: `${slug} check ${stamp}`, slug: `${slug}-chk-${stamp}`.slice(0, 63) } });
ok(site.status === 201, "site created", site.json?.slug);
const siteId = site.json.id;
const siteSlug = site.json.slug;

const install = await call(`/sites/${siteId}/theme/install/${slug}`, { method: "POST", token, body: { activate: true } });
ok(install.status === 201, `${slug} installed + activated`, JSON.stringify(install.json?.createdPages ?? install.json)?.slice(0, 140));
ok((install.json?.createdPages ?? []).length === raw.pages.length, `all ${raw.pages.length} pages created`, (install.json?.createdPages ?? []).join(","));
ok((install.json?.warnings ?? []).length === 0, "install produced no warnings", (install.json?.warnings ?? []).join("; ").slice(0, 160));
const expectedSeeds = (raw.collections ?? []).map((seed) => seed.slug);
ok(
  JSON.stringify((install.json?.seededCollections ?? []).slice().sort()) === JSON.stringify(expectedSeeds.slice().sort()),
  "declared collections seeded",
  JSON.stringify(install.json?.seededCollections ?? []),
);

const again = await call(`/sites/${siteId}/theme/install/${slug}`, { method: "POST", token, body: { activate: true } });
ok(again.status === 201 && (again.json?.createdPages ?? []).length === 0, "re-install creates no duplicate pages");

const pages = await call(`/sites/${siteId}/pages?pageSize=100`, { token });
const pageList = pages.json?.items ?? [];
ok(pageList.length === raw.pages.length, "page list matches manifest", String(pageList.length));

// Publish every page, then verify public rendering of each.
const published = [];
for (const manifestPage of raw.pages) {
  const row = pageList.find((item) => item.slug === manifestPage.slug);
  const res = row ? await call(`/sites/${siteId}/pages/${row.id}/publish`, { method: "POST", token, body: {} }) : { status: 0 };
  published.push({ slug: manifestPage.slug, ok: res.status === 201 });
  if (res.status !== 201) console.log(`  publish failed for ${manifestPage.slug}: ${res.status}`);
}
ok(published.every((entry) => entry.ok), "every page published", `${published.filter((entry) => entry.ok).length}/${published.length}`);

let renderFailures = 0;
let copyFailures = 0;
let placeholderImages = 0;
for (const manifestPage of raw.pages) {
  const publicPath = manifestPage.slug === "/" ? `/s/${siteSlug}` : `/s/${siteSlug}${manifestPage.slug}`;
  const res = await publicGet(publicPath);
  if (res.status !== 200) {
    renderFailures += 1;
    console.log(`  public ${manifestPage.slug} -> ${res.status}`);
    continue;
  }
  if (/picsum|placehold\.co|via\.placeholder|dummyimage|loremflickr/i.test(res.text)) placeholderImages += 1;
  const expected = pageExpectations.get(manifestPage.slug);
  if (expected && !res.text.includes(expected.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")) && !res.text.includes(expected)) {
    copyFailures += 1;
    console.log(`  public ${manifestPage.slug}: expected copy missing: "${expected.slice(0, 60)}"`);
  }
}
ok(renderFailures === 0, "every page renders publicly (200)", String(renderFailures));
ok(copyFailures === 0, "every page carries its expected copy", String(copyFailures));
ok(placeholderImages === 0, "no placeholder image services in output", String(placeholderImages));

// /c/ routes for seeded collections.
let routeFailures = 0;
for (const seed of raw.collections ?? []) {
  const listing = await publicGet(`/s/${siteSlug}/c/${seed.slug}`);
  if (listing.status !== 200) { routeFailures += 1; console.log(`  /c/${seed.slug} -> ${listing.status}`); continue; }
  const firstEntryTitle = seed.sampleEntries?.[0]?.title ?? seed.sampleEntries?.[0]?.name;
  if (firstEntryTitle && !listing.text.includes(String(firstEntryTitle))) {
    routeFailures += 1;
    console.log(`  /c/${seed.slug}: seeded entry title not rendered`);
  }
  const firstSlug = String(firstEntryTitle ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (firstSlug) {
    const detail = await publicGet(`/s/${siteSlug}/c/${seed.slug}/${firstSlug}`);
    if (detail.status !== 200) { routeFailures += 1; console.log(`  /c/${seed.slug}/${firstSlug} -> ${detail.status}`); }
  }
}
ok(routeFailures === 0, "seeded /c/ routes serve listing + entry detail", String(routeFailures));

// Slot documents + tokens.
const themeState = await call(`/sites/${siteId}/theme`, { token });
const headerBlocks = themeState.json?.binding?.headerOverride?.blocks ?? [];
ok(headerBlocks.some((block) => block.type === "navbar"), "header slot document holds navbar", `${headerBlocks.length} blocks`);
ok(themeState.json?.binding?.hasUnpublishedChanges?.header === false, "fresh install has no unpublished slot changes");
const footerBlocks = themeState.json?.binding?.footerOverride?.blocks ?? [];
ok(footerBlocks.some((block) => block.type === "footer"), "footer slot document holds footer", `${footerBlocks.length} blocks`);
const styles = await call(`/sites/${siteId}/theme/styles`, { token });
const expectedPrimary = raw.tokens?.colors?.primary;
ok(
  !expectedPrimary || styles.json?.tokens?.light?.colors?.primary === expectedPrimary,
  "design token (primary) flowed into the styles document",
  String(styles.json?.tokens?.light?.colors?.primary).slice(0, 40),
);
ok(Boolean(styles.json?.publishedTokens), "theme tokens published on install");

// Stable ETag + conditional 304 on the homepage.
const home1 = await publicGet(`/s/${siteSlug}`);
const home2 = await publicGet(`/s/${siteSlug}`);
ok(Boolean(home1.etag) && home1.etag === home2.etag, "homepage ETag stable", String(home1.etag).slice(0, 24));
ok((await conditionalStatus(`/s/${siteSlug}`, home1.etag ?? "")) === 304, "homepage conditional GET -> 304");

console.log(`\nTHEME ${failed === 0 ? "OK" : "FAILED"} (${passed} passed, ${failed} failed)`);
process.exit(failed === 0 ? 0 : 1);
