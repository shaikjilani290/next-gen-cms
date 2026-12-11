import type { ContentBlock, PageContent, SeoSettings } from "@yourcms/shared-types";
import { escapeHtml, safeHref, styleAttr, type MediaResolver, type ResolvedCollection, type ResolvedCurrentEntry, type ResolvedForm } from "./html";
import { renderBlock, renderBlocks, type RenderOptions } from "./registry";
import { blockShell } from "./blocks-layout";
import { footerRenderer, navbarRenderer } from "./blocks-nav";

export interface SiteRenderContext {
  siteName: string;
  /** Absolute origin, e.g. https://example.com - used for canonical URLs. */
  origin: string;
  path: string;
  locale?: string;
  resolveMedia: MediaResolver;
  headerBlocks?: ContentBlock[];
  footerBlocks?: ContentBlock[];
  logoUrl?: string | null;
  /** Page-level overrides. */
  hideHeader?: boolean;
  hideFooter?: boolean;
  /** Published forms keyed by form id (form blocks resolve through this). */
  forms?: Record<string, ResolvedForm>;
  /** id -> name for known-but-unpublished forms (builder placeholders only). */
  formNames?: Record<string, string>;
  /** Collections keyed by id with PUBLISHED entries (collection blocks). */
  collections?: Record<string, ResolvedCollection>;
  /** The entry bound to a dynamic detail route (collection-entry blocks). */
  currentEntry?: ResolvedCurrentEntry | null;
  /** id -> name for all collections (builder-mode signal + placeholders). */
  collectionNames?: Record<string, string>;
}

export interface DocumentRenderInput {
  page: PageContent;
  seo: SeoSettings;
  site: SiteRenderContext;
  /** Raw, already-validated CSS from the theme/tokens (never user CSS with @import). */
  tokensCss?: string;
  themeCss?: string;
  /** Structured data (JSON-LD) - serialised with </script> neutralised. */
  structuredData?: Record<string, unknown>[];
  bodyClass?: string;
}

function safeCss(css: string | undefined): string {
  if (!css) return "";
  // Strip anything that could break out of a <style> element.
  return css.replace(/<\/?style/gi, "").replace(/<\/script/gi, "");
}

function jsonLd(data: Record<string, unknown>[]): string {
  return data
    .filter(Boolean)
    .map((item) => {
      const json = JSON.stringify(item).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
      return '<script type="application/ld+json">' + json + "</script>";
    })
    .join("");
}

export const BASE_CSS = `
:root{--radius:8px;--container-max:1200px;--gutter:1.5rem;--font-sans:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;}
*,*::before,*::after{box-sizing:border-box;}
body{margin:0;font-family:var(--font-sans);background:var(--color-background,#fff);color:var(--color-foreground,#111);line-height:1.6;-webkit-font-smoothing:antialiased;}
img,video{max-width:100%;height:auto;}
h1,h2,h3,h4,h5,h6{font-family:var(--font-display,var(--font-sans));line-height:1.15;letter-spacing:-.01em;}
a{color:inherit;}
.yc-container{max-width:var(--container-max);margin:0 auto;padding-left:var(--gutter);padding-right:var(--gutter);}
.yc-container-full{max-width:none;}
.yc-container-narrow{max-width:760px;}
.yc-visually-hidden{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0;}
.yc-btn{display:inline-flex;align-items:center;gap:.5rem;padding:.75rem 1.25rem;border-radius:var(--radius);font-weight:600;text-decoration:none;border:1px solid transparent;cursor:pointer;transition:transform .15s ease,opacity .15s ease;}
.yc-btn:hover{transform:translateY(-1px);}
.yc-btn-primary{background:var(--color-primary,#111);color:var(--color-primary-foreground,#fff);}
.yc-btn-secondary{background:var(--color-muted,#f4f4f5);color:var(--color-foreground,#111);}
.yc-btn-outline{border-color:var(--color-border,#ddd);color:inherit;}
.yc-btn-ghost{background:transparent;color:inherit;}
.yc-btn-link{padding:0;border:0;background:none;text-decoration:underline;}
.yc-btn-sm{padding:.5rem .875rem;font-size:.875rem;}
.yc-btn-lg{padding:1rem 1.75rem;font-size:1.05rem;}
.yc-btn-block{width:100%;justify-content:center;}
.yc-tone-muted{color:var(--color-muted-foreground,#6b7280);}
.yc-tone-primary{color:var(--color-primary,#111);}
.yc-tone-accent{color:var(--color-accent,#111);}
.yc-tone-inverted{color:var(--color-primary-foreground,#fff);}
.yc-align-left{text-align:left;}.yc-align-center{text-align:center;}.yc-align-right{text-align:right;}
.yc-heading-display{font-size:clamp(2.5rem,6vw,4.5rem);}.yc-heading-xl{font-size:clamp(2rem,4vw,3rem);}
.yc-heading-lg{font-size:clamp(1.5rem,3vw,2.25rem);}.yc-heading-md{font-size:1.5rem;}
.yc-heading-sm{font-size:1.25rem;}.yc-heading-xs{font-size:1.05rem;}
.yc-text-lg{font-size:1.125rem;}.yc-text-md{font-size:1rem;}.yc-text-sm{font-size:.925rem;}.yc-text-xs{font-size:.85rem;}
.yc-lead{font-size:1.15rem;color:var(--color-muted-foreground,#52525b);}
.yc-balance{text-wrap:balance;}
.yc-gradient-text{background-image:var(--gradient-accent,var(--gradient-hero,linear-gradient(135deg,#6366f1,#ec4899)));-webkit-background-clip:text;background-clip:text;color:transparent;}
.yc-bg-surface{background:var(--color-card,#fff);}.yc-bg-muted{background:var(--color-muted,#f4f4f5);}
.yc-bg-primary{background:var(--color-primary,#111);color:var(--color-primary-foreground,#fff);}
.yc-bg-accent{background:var(--color-accent,#eee);}.yc-bg-gradient{background-image:var(--gradient-hero,linear-gradient(135deg,#6366f1,#ec4899));}
.yc-block-error,.yc-block-missing{display:none;}
.yc-hidden{display:none!important;}
.yc-card-bordered{border:1px solid var(--color-border,#e5e7eb);}
.yc-figure{margin:0;}.yc-figure figcaption{font-size:.875rem;color:var(--color-muted-foreground,#6b7280);margin-top:.5rem;}
.yc-badge{display:inline-flex;align-items:center;gap:.4rem;padding:.2rem .65rem;border-radius:9999px;font-size:.8rem;font-weight:600;background:var(--color-muted,#f4f4f5);}
.yc-badge-primary{background:var(--color-primary,#111);color:var(--color-primary-foreground,#fff);}
.yc-badge-accent{background:var(--color-accent,#eee);}.yc-badge-success{background:#dcfce7;color:#166534;}
.yc-badge-warning{background:#fef3c7;color:#92400e;}.yc-badge-dot{width:.4rem;height:.4rem;border-radius:9999px;background:currentColor;}
.yc-divider{border-top-style:inherit;}
.yc-divider-gradient{border:0;height:1px;background-image:var(--gradient-accent,var(--gradient-hero));}
.yc-list{padding-left:1.25rem;margin:0;display:flex;flex-direction:column;gap:.4rem;}
.yc-richtext h2,.yc-richtext h3{margin-top:2rem;}
.yc-richtext p{margin:.75rem 0;}
.yc-muted{color:var(--color-muted-foreground,#6b7280);}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important;scroll-behavior:auto!important;}}
@media (max-width:640px){.yc-hide-mobile{display:none!important;}}
@media (min-width:641px) and (max-width:1024px){.yc-hide-tablet{display:none!important;}}
`;

/** Render the page body (header + blocks + footer) as semantic HTML. */
export function renderPageBody(input: DocumentRenderInput): string {
  const { page, site } = input;
  const options: RenderOptions = {
    resolveMedia: site.resolveMedia,
    siteName: site.siteName,
    baseUrl: site.origin + site.path,
    forms: site.forms,
    formNames: site.formNames,
    collections: site.collections,
    currentEntry: site.currentEntry,
    collectionNames: site.collectionNames,
  };
  const header =
    site.hideHeader || page.settings.hideHeader
      ? ""
      : site.headerBlocks && site.headerBlocks.length > 0
        ? '<header class="yc-site-header">' + renderBlocks(site.headerBlocks, options) + "</header>"
        : navbarRenderer(
            {
              id: "site-header",
              type: "navbar",
              version: 1,
              props: { links: [], style: "solid", showLogo: true, logoMediaId: undefined, sticky: true },
            } as unknown as ContentBlock,
            options,
            (child) => renderBlock(child, options),
          );
  const main = '<main id="main-content" class="yc-main">' + renderBlocks(page.blocks, options) + "</main>";
  const footer =
    site.hideFooter || page.settings.hideFooter
      ? ""
      : site.footerBlocks && site.footerBlocks.length > 0
        ? '<footer class="yc-site-footer">' + renderBlocks(site.footerBlocks, options) + "</footer>"
        : "";
  const skip = '<a class="yc-visually-hidden" href="#main-content">Skip to content</a>';
  const pageStyles = [
    page.settings.backgroundColor ? ":root{--page-bg:" + page.settings.backgroundColor + ";}body{background:var(--page-bg);}" : "",
  ].filter(Boolean).join("");
  return (
    (pageStyles ? "<style>" + safeCss(pageStyles) + "</style>" : "") +
    skip +
    header +
    main +
    footer
  );
}

/** Full HTML document with all SEO tags. Used by the public site renderer. */
export function renderDocument(input: DocumentRenderInput): string {
  const { page, seo, site } = input;
  const canonical = safeHref(seo.canonical) ?? site.origin + site.path;
  const robots = seo.robots ?? "index,follow";
  const title = (seo.title ?? page.settings.title ?? site.siteName).slice(0, 200);
  const description = (seo.description ?? "").slice(0, 320);
  const ogTitle = seo.ogTitle ?? title;
  const ogDescription = seo.ogDescription ?? description;
  const ogImage = safeHref(seo.ogImage);
  const twitterCard = seo.twitterCard ?? "summary_large_image";
  const tags = [
    "<title>" + escapeHtml(title) + "</title>",
    description ? '<meta name="description" content="' + escapeHtml(description) + '" />' : "",
    '<meta name="robots" content="' + escapeHtml(robots) + '" />',
    '<link rel="canonical" href="' + escapeHtml(canonical) + '" />',
    '<meta property="og:type" content="website" />',
    '<meta property="og:title" content="' + escapeHtml(ogTitle) + '" />',
    ogDescription ? '<meta property="og:description" content="' + escapeHtml(ogDescription) + '" />' : "",
    ogImage ? '<meta property="og:image" content="' + escapeHtml(ogImage) + '" />' : "",
    '<meta property="og:url" content="' + escapeHtml(canonical) + '" />',
    '<meta name="twitter:card" content="' + escapeHtml(twitterCard) + '" />',
    '<meta name="twitter:title" content="' + escapeHtml(ogTitle) + '" />',
    ogDescription ? '<meta name="twitter:description" content="' + escapeHtml(ogDescription) + '" />' : "",
    ogImage ? '<meta name="twitter:image" content="' + escapeHtml(ogImage) + '" />' : "",
    site.locale ? '<meta property="og:locale" content="' + escapeHtml(site.locale) + '" />' : "",
    '<meta name="viewport" content="width=device-width, initial-scale=1" />',
  ].filter(Boolean).join("\n    ");
  const body = renderPageBody(input);
  return (
    "<!doctype html>\n" +
    '<html lang="' + escapeHtml(site.locale ?? "en") + '">\n<head>\n    <meta charset="utf-8" />\n    ' + tags +
    "\n    <style>" + safeCss(BASE_CSS) + "</style>" +
    (input.tokensCss ? "<style>" + safeCss(input.tokensCss) + "</style>" : "") +
    (input.themeCss ? "<style>" + safeCss(input.themeCss) + "</style>" : "") +
    (page.settings.customCss ? "<style>" + safeCss(page.settings.customCss) + "</style>" : "") +
    "\n</head>\n" +
    '<body class="' + escapeHtml(input.bodyClass ?? "yc-page") + '">\n' + body +
    (input.structuredData ? "\n" + jsonLd(input.structuredData) : "") +
    "\n</body>\n</html>"
  );
}

export { escapeHtml, safeHref, styleAttr, blockShell };
export type { MediaResolver };
