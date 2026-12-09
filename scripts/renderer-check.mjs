import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const renderer = require("../packages/renderer/dist/index.js");
const { blockRegistry } = require("../packages/block-registry/dist/index.js");
const themeEngine = require("../packages/theme-engine/dist/index.js");
const atlas = require("../themes/atlas/theme.json");

let failures = 0;
function check(condition, label, detail = "") {
  console.log((condition ? "PASS " : "FAIL ") + label + (detail ? " - " + detail : ""));
  if (!condition) failures += 1;
}

// 1. Registry parity: every registered block type has a renderer.
const registered = blockRegistry.all().map((b) => b.type).sort();
const renderers = Object.keys(renderer.BLOCK_RENDERERS).sort();
const missing = registered.filter((type) => !renderers.includes(type));
const extra = renderers.filter((type) => !registered.includes(type));
check(missing.length === 0, "every registered block has a renderer", missing.join(",") || registered.length + " types");
check(extra.length === 0, "no orphan renderers", extra.join(","));

// 2. Hostile content must never become executable markup.
const hostile = {
  id: "evil",
  type: "paragraph",
  version: 1,
  props: {
    text: '<img src=x onerror="alert(1)"><script>alert(document.cookie)</script>',
  },
  styles: { color: "red", backgroundColor: "url(javascript:alert(1))", fontFamily: "Comic Sans;}</style><script>" },
};
const hostileHtml = renderer.renderBlock(hostile, { resolveMedia: () => null });
check(!/<script/i.test(hostileHtml), "script tag injected via text is escaped", hostileHtml.slice(0, 90));
check(!/<img[^>]*onerror/i.test(hostileHtml) && hostileHtml.includes("&lt;img"), "event handler attribute is escaped", hostileHtml.slice(hostileHtml.indexOf("<p"), hostileHtml.indexOf("</p>") + 4));
check(!/javascript:/i.test(hostileHtml), "javascript: URL in style is dropped");
check(!/Comic Sans/.test(hostileHtml) || !/script/i.test(hostileHtml), "font family injection neutralised");

// 3. Unsafe links are not rendered as anchors.
for (const href of ["javascript:alert(1)", "data:text/html;base64,PHNjcmlwdD4=", "//evil.example/x", "https://example.com/ok"]) {
  const block = { id: "l", type: "cta-button", version: 1, props: { label: "Go", href } };
  const html = renderer.renderBlock(block, { resolveMedia: () => null });
  const expectAnchor = href.startsWith("https://");
  check(expectAnchor === html.includes("<a "), "link handling: " + href, expectAnchor ? "anchor" : "no anchor");
}

// 4. Media resolver: missing media renders nothing rather than a broken tag.
const noMedia = renderer.renderBlock({ id: "i", type: "image", version: 1, props: { mediaId: "missing" } }, { resolveMedia: () => null });
check(noMedia.trim() === "" || !noMedia.includes("<img"), "missing media does not emit a broken img");

// 5. Every theme page renders, and the document is complete + semantic.
const plan = themeEngine.planThemeInstall(themeEngine.themeManifestSchema.parse(atlas), {
  registry: blockRegistry,
  existingPageSlugs: [],
  planSlugs: ["free"],
});
let renderedBlocks = 0;
for (const page of plan.pages) {
  const content = { schemaVersion: 1, pageId: "p", settings: { title: page.title, layout: page.layout }, blocks: page.blocks };
  const html = renderer.renderDocument({
    page: content,
    seo: { title: page.title, description: page.description ?? "Theme page" },
    site: {
      siteName: "Test Site",
      origin: "https://example.com",
      path: page.slug,
      resolveMedia: () => ({ url: "https://cdn.example.com/x.png", alt: "x", width: 100, height: 50 }),
      headerBlocks: plan.layouts[0].headerBlocks,
      footerBlocks: plan.layouts[0].footerBlocks,
    },
    tokensCss: ":root{--color-primary:#6366f1;}",
  });
  renderedBlocks += page.blocks.length;
  check(html.startsWith("<!doctype html>") && html.includes("</html>"), "document renders: " + page.slug, page.blocks.length + " blocks");
  check(html.includes('<link rel="canonical" href="https://example.com' + page.slug + '"'), "canonical for " + page.slug);
  check(html.includes("<title>"), "title tag for " + page.slug);
  check(html.includes("<header") && html.includes("<main") && html.includes("<footer"), "landmarks present for " + page.slug);
  check(!/<script(?![^>]*application\/ld\+json)/i.test(html), "no executable script tags in " + page.slug);
  const headings = (html.match(/<h[1-6][ >]/g) || []).length;
  check(headings >= 1, "page has headings: " + page.slug, headings + " headings");
}
check(plan.pages.length >= 5, "atlas theme renders all pages", plan.pages.length + " pages");

// 6. Screen-reader level guarantees.
const simple = renderer.renderDocument({
  page: { schemaVersion: 1, pageId: "p", settings: { title: "A", layout: "standard" }, blocks: [] },
  seo: { title: "A" },
  site: { siteName: "S", origin: "https://example.com", path: "/", resolveMedia: () => null },
});
check(simple.includes('lang="en"'), "html lang is set");
check(simple.includes('name="viewport"'), "viewport meta present");
check(simple.includes("prefers-reduced-motion"), "reduced-motion support present");
check(simple.includes("Skip to content"), "skip link present");

console.log(failures ? "RENDERER FAILED (" + failures + ")" : "RENDERER OK");
process.exitCode = failures ? 1 : 0;
