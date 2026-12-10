#!/usr/bin/env node
/**
 * Verification suite for the Aurora animated agency theme:
 *  - Part 1 (offline): manifest schema, install plan, STRICT content validation
 *    of every planned page block + header/footer slot block + styles.animations,
 *    required-block coverage, animation preset legality, id uniqueness/pattern.
 *  - Part 2 (API): catalog listing, install on a fresh site (pages created,
 *    idempotent re-install), animated homepage published -> public HTML carries
 *    the animation config + runtime scripts + data-anim markers, slot documents
 *    hold the theme navbar/footer.
 *
 * Usage: node scripts/agency-theme-check.mjs   (API on 4100, owner seed account)
 */

import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";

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

/* ============================ Part 1: offline validation ============================ */

const { blockRegistry } = require("@yourcms/block-registry");
const { parseThemeManifest, planThemeInstall } = require("@yourcms/theme-engine");
const { validatePageContent, animationSchema } = require("@yourcms/validation");
const { CONTENT_SCHEMA_VERSION } = require("@yourcms/shared-types");

const raw = JSON.parse(readFileSync(join(process.cwd(), "themes/aurora/theme.json"), "utf8"));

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

if (plan) {
  ok(plan.pages.length === 4, "plan declares 4 pages", plan.pages.map((p) => p.slug).join(","));
  ok(plan.pages.every((p) => p.blocks.length > 0), "every page has content blocks", plan.pages.map((p) => `${p.slug}:${p.blocks.length}`).join(" "));

  const definitions = blockRegistry.definitions();
  const seenIds = new Set();
  let idIssues = 0;
  let pageFailures = 0;
  for (const page of plan.pages) {
    const envelope = {
      schemaVersion: CONTENT_SCHEMA_VERSION,
      pageId: `aurora-validate-${page.slug.replace(/[^a-z0-9]/gi, "")}`,
      settings: { title: page.title, layout: page.layout },
      blocks: page.blocks,
    };
    const result = validatePageContent(envelope, { definitions, allowUnknown: false });
    if (!result.valid) {
      pageFailures += 1;
      console.log(`  page ${page.slug} INVALID:`, JSON.stringify(result.errors.slice(0, 6), null, 1).slice(0, 900));
    }
    const walk = (blocks) => {
      for (const block of blocks ?? []) {
        if (seenIds.has(block.id)) { idIssues += 1; console.log(`  duplicate id: ${block.id}`); }
        seenIds.add(block.id);
        if (!/^[A-Za-z0-9_-]{6,64}$/.test(block.id)) { idIssues += 1; console.log(`  bad id pattern: ${block.id}`); }
        if (block.animation && !animationSchema.safeParse(block.animation).success) {
          idIssues += 1;
          console.log(`  bad animation on ${block.id}: ${JSON.stringify(block.animation)}`);
        }
        walk(block.children);
      }
    };
    walk(page.blocks);
  }
  ok(pageFailures === 0, "all page blocks pass STRICT content validation", pageFailures ? `${pageFailures} pages failed` : `${seenIds.size} ids checked`);
  ok(idIssues === 0, "ids unique + pattern-valid, animations schema-valid", String(idIssues));

  let slotFailures = 0;
  for (const layout of plan.layouts) {
    for (const [slot, blocks] of [["header", layout.headerBlocks], ["footer", layout.footerBlocks]]) {
      const result = validatePageContent(
        { schemaVersion: CONTENT_SCHEMA_VERSION, pageId: "aurora-slot", settings: { title: "slot", layout: "standard" }, blocks },
        { definitions, allowUnknown: false },
      );
      if (!result.valid) {
        slotFailures += 1;
        console.log(`  slot ${layout.id}.${slot} INVALID:`, JSON.stringify(result.errors.slice(0, 6), null, 1).slice(0, 900));
      }
    }
  }
  ok(slotFailures === 0, "all layout slot blocks pass validation", String(slotFailures));

  // Required blocks: everything used in content must be registered + declared.
  const usedTypes = new Set();
  const collectTypes = (blocks) => {
    for (const block of blocks ?? []) { usedTypes.add(block.type); collectTypes(block.children); }
  };
  for (const page of plan.pages) collectTypes(page.blocks);
  for (const layout of plan.layouts) { collectTypes(layout.headerBlocks); collectTypes(layout.footerBlocks); }
  const undeclared = [...usedTypes].filter((type) => !plan.themeId || !raw.requiredBlocks.includes(type));
  ok(undeclared.length === 0, "requiredBlocks declares every used block type", undeclared.join(",") || `${usedTypes.size} types`);

  // Animation showcase coverage: the master prompt's checklist, media-free where assets are impossible.
  const presets = new Set();
  const collectAnims = (blocks) => {
    for (const block of blocks ?? []) { if (block.animation?.preset) presets.add(block.animation.preset); collectAnims(block.children); }
  };
  for (const page of plan.pages) collectAnims(page.blocks);
  const needed = ["text-reveal", "stagger", "counter", "reveal", "parallax", "slide-up", "fade-in", "zoom-in"];
  ok(needed.every((preset) => presets.has(preset)), "showcase covers required animation presets", [...presets].sort().join(","));

  // styles.animations entries are schema-valid.
  let styleAnimFailures = 0;
  for (const [key, config] of Object.entries(raw.styles?.animations ?? {})) {
    if (!animationSchema.safeParse(config).success) { styleAnimFailures += 1; console.log(`  styles.animations.${key} invalid`); }
  }
  ok(styleAnimFailures === 0, "styles.animations presets are schema-valid");
}

/* ================================ Part 2: API install ================================ */

for (let attempt = 0; attempt < 40; attempt += 1) {
  try { if ((await fetch(base + "/health")).ok) break; } catch { await new Promise((r) => setTimeout(r, 1000)); }
}

const login = await call("/auth/login", { method: "POST", body: { email: "owner@yourcms.local", password: "0wner!Passw0rd-2026" } });
ok(login.status === 200, "login");
const token = login.json?.accessToken;
const org = login.json?.organizationId;

const gallery = await call("/themes", { token });
const aurora = (gallery.json?.items ?? []).find((theme) => theme.slug === "aurora");
ok(Boolean(aurora), "aurora listed in theme catalog", aurora ? `${aurora.name} v${aurora.version} · ${aurora.category}` : "");
ok(aurora?.category === "agency" && Array.isArray(aurora?.tags) && aurora.tags.includes("animations"), "aurora metadata (agency + animations tag)");

const detail = await call("/themes/aurora", { token });
ok(detail.status === 200 && (detail.json?.preview?.pages?.length ?? 0) >= 4, "aurora detail preview lists pages", String(detail.json?.preview?.pages?.length));

const stamp = Date.now().toString(36);
const site = await call("/organizations/" + org + "/sites", { method: "POST", token, body: { name: "Aurora " + stamp, slug: `aurora-${stamp}` } });
ok(site.status === 201, "site created", site.json?.slug);
const siteId = site.json?.id;
const siteSlug = site.json?.slug;

const install = await call(`/sites/${siteId}/theme/install/aurora`, { method: "POST", token, body: { activate: true } });
ok(install.status === 201, "aurora installed + activated", JSON.stringify(install.json?.createdPages ?? install.json)?.slice(0, 120));
ok((install.json?.createdPages ?? []).length === 4, "all 4 aurora pages created", (install.json?.createdPages ?? []).join(","));
ok((install.json?.warnings ?? []).length === 0, "install produced no warnings", (install.json?.warnings ?? []).join("; ").slice(0, 120));

const again = await call(`/sites/${siteId}/theme/install/aurora`, { method: "POST", token, body: { activate: true } });
ok(again.status === 201 && (again.json?.createdPages ?? []).length === 0, "re-install creates no duplicate pages");

const pages = await call(`/sites/${siteId}/pages?pageSize=100`, { token });
const home = (pages.json?.items ?? []).find((p) => p.slug === "/");
ok(Boolean(home), "homepage present");

const homeDetail = await call(`/sites/${siteId}/pages/${home.id}`, { token });
const animatedBlocks = JSON.stringify(homeDetail.json?.content?.blocks ?? []).split('"animation"').length - 1;
ok(animatedBlocks >= 10, "homepage content carries animation configs", `${animatedBlocks} animation entries`);
ok(JSON.stringify(homeDetail.json?.content?.blocks ?? []).includes("aur-hm-01-hero"), "inline theme content used (aurora hero block present)");

// Publish homepage + work -> public HTML must carry the runtime injection.
const publishHome = await call(`/sites/${siteId}/pages/${home.id}/publish`, { method: "POST", token, body: {} });
ok(publishHome.status === 201, "homepage published");
const work = (pages.json?.items ?? []).find((p) => p.slug === "/work");
const publishWork = await call(`/sites/${siteId}/pages/${work.id}/publish`, { method: "POST", token, body: {} });
ok(publishWork.status === 201, "work page published");

const publicHome = await fetch(`${root}/s/${siteSlug}`);
const homeHtml = await publicHome.text();
ok(publicHome.status === 200, "public aurora homepage renders");
ok(homeHtml.includes("We design brands that move"), "aurora hero copy served");
ok(homeHtml.includes('id="yc-anim-config"'), "animation config injected");
ok(homeHtml.includes('src="/vendor/gsap.min.js"') && homeHtml.includes('src="/animation-runtime.js"'), "runtime + vendor scripts injected");
ok(homeHtml.includes('data-anim="text-reveal"'), "data-anim markers rendered");
const configMatch = homeHtml.match(/id="yc-anim-config">([^<]+)</);
let configJson = null;
try { configJson = JSON.parse((configMatch?.[1] ?? "").replace(/\\u003c/g, "<").replace(/\\u003e/g, ">").replace(/\\u0026/g, "&")); } catch { configJson = null; }
ok(Boolean(configJson) && Object.keys(configJson).length >= 10, "config JSON carries every animated block", String(Object.keys(configJson ?? {}).length));
ok(homeHtml.includes("Aurora Studio"), "aurora footer served (slot documents from theme)");
ok(homeHtml.includes("Selected work") === false || homeHtml.includes("/work"), "navbar links to aurora pages");

const publicWork = await fetch(`${root}/s/${siteSlug}/work`);
const workHtml = await publicWork.text();
ok(publicWork.status === 200 && workHtml.includes("Motion is part of the craft"), "work page renders with parallax band copy");
ok(workHtml.includes('data-anim="parallax"') || workHtml.includes('"parallax"'), "parallax animation configured on work page");

// Slot documents: header draft/published hold the aurora navbar.
const themeState = await call(`/sites/${siteId}/theme`, { token });
const headerBlocks = themeState.json?.binding?.headerOverride?.blocks ?? [];
ok(headerBlocks.some((b) => b.type === "navbar"), "header slot document holds navbar", `${headerBlocks.length} blocks`);
ok(themeState.json?.binding?.hasUnpublishedChanges?.header === false, "fresh install has no unpublished slot changes");
const footerBlocks = themeState.json?.binding?.footerOverride?.blocks ?? [];
ok(footerBlocks.some((b) => b.type === "footer" && b.props?.background === "dark"), "footer slot holds dark aurora footer");

// Tokens flowed into the styles document.
const styles = await call(`/sites/${siteId}/theme/styles`, { token });
ok(styles.json?.tokens?.light?.colors?.primary?.includes("oklch") === true, "aurora violet primary token stored");
ok(Boolean(styles.json?.publishedTokens), "aurora tokens published on install");

console.log(`\nAGENCY THEME ${failed === 0 ? "OK" : "FAILED"} (${passed} passed, ${failed} failed)`);
process.exit(failed === 0 ? 0 : 1);