import { cx, escapeHtml, safeHref, styleAttr, type RenderContext } from "./html";
import { arr, blockShell, bool, num, pick, props, str, type BlockRenderer } from "./blocks-layout";

interface NavLink {
  label?: string;
  href?: string;
  children?: NavLink[];
  target?: string;
  description?: string;
}

function navList(items: NavLink[], level = 0): string {
  if (items.length === 0) return "";
  const body = items
    .map((item) => {
      const label = escapeHtml(str(item.label));
      const href = safeHref(item.href);
      const target = item.target === "_blank";
      const link = href
        ? '<a href="' + escapeHtml(href) + '"' + (target ? ' target="_blank" rel="noopener noreferrer"' : "") + ">" + label + "</a>"
        : "<span>" + label + "</span>";
      const children = item.children && item.children.length > 0 ? navList(item.children, level + 1) : "";
      return "<li>" + link + children + "</li>";
    })
    .join("");
  return '<ul class="yc-nav-links' + (level > 0 ? " yc-nav-sub" : "") + '">' + body + "</ul>";
}

export const navbarRenderer: BlockRenderer = (block, context) => {
  const p = props(block);
  const links = arr<NavLink>(p.links);
  const style = pick(p.style, ["solid", "transparent", "glass", "bordered"], "solid");
  const logo = typeof p.logoMediaId === "string" ? context.resolveMedia(p.logoMediaId) : null;
  const brand = bool(p.showLogo, true)
    ? logo
      ? '<a class="yc-navbar-brand" href="/"><img src="' + escapeHtml(logo.url) + '" alt="' + escapeHtml(logo.alt ?? context.siteName ?? "") + '" height="32" /></a>'
      : '<a class="yc-navbar-brand" href="/">' + escapeHtml(context.siteName ?? "") + "</a>"
    : "";
  const ctaLabel = str(p.ctaLabel);
  const ctaHref = safeHref(p.ctaHref);
  const cta = ctaLabel && ctaHref ? '<a class="yc-btn yc-btn-primary" href="' + escapeHtml(ctaHref) + '">' + escapeHtml(ctaLabel) + "</a>" : "";
  const css =
    ".yc-navbar{display:flex;align-items:center;justify-content:space-between;gap:1.5rem;padding:1rem 0;}" +
    ".yc-navbar-solid{background:var(--color-background);}" +
    ".yc-navbar-transparent{background:transparent;}" +
    ".yc-navbar-glass{background:color-mix(in oklab,var(--color-background) 72%,transparent);backdrop-filter:blur(14px);}" +
    ".yc-navbar-bordered{border-bottom:1px solid var(--color-border);}" +
    (bool(p.sticky) ? ".yc-navbar{position:sticky;top:0;z-index:40;}" : "") +
    ".yc-nav-links{display:flex;gap:1.5rem;list-style:none;margin:0;padding:0;align-items:center;flex-wrap:wrap;}" +
    ".yc-nav-links a{color:var(--color-foreground);text-decoration:none;font-weight:500;}" +
    ".yc-nav-sub{position:absolute;flex-direction:column;gap:.5rem;padding:.75rem 1rem;background:var(--color-card);border-radius:var(--radius);box-shadow:var(--shadow-md);min-width:12rem;}" +
    ".yc-navbar li{position:relative;}" +
    "@media (max-width:768px){.yc-nav-links{display:none;}.yc-navbar-mobile-toggle{display:inline-flex;}}" +
    ".yc-navbar-mobile-toggle{display:none;}" +
    ".yc-navbar[data-mobile=inline] .yc-nav-links{display:flex;flex-wrap:wrap;}";
  const body =
    '<div class="yc-container">' +
    '<nav class="yc-navbar yc-navbar-' + style + '" aria-label="Main navigation" data-mobile="' + escapeHtml(pick(p.mobile, ["drawer", "sheet", "inline"], "drawer")) + '">' +
    brand +
    navList(links) +
    '<div class="yc-navbar-actions">' + cta + "</div>" +
    "</nav></div>";
  return "<style>" + css + "</style>" + blockShell(block, body);
};

export const footerRenderer: BlockRenderer = (block, context) => {
  const p = props(block);
  const background = pick(p.background, ["surface", "muted", "dark", "gradient"], "muted");
  const groups = arr<{ title?: string; links?: NavLink[] }>(p.groups);
  const socials = arr<{ label?: string; href?: string; icon?: string }>(p.socials);
  const year = new Date().getFullYear();
  const copyrightRaw = str(p.copyright);
  const copyright = escapeHtml(copyrightRaw.replace(/\{year\}/g, String(year)) || context.siteName || "");
  const groupHtml = groups
    .map((group) => "<div class=\"yc-footer-group\">" + (str(group.title) ? "<h2 class=\"yc-footer-title\">" + escapeHtml(str(group.title)) + "</h2>" : "") + navList(arr<NavLink>(group.links)) + "</div>")
    .join("");
  const socialHtml = socials.length
    ? '<ul class="yc-footer-socials">' + socials.map((social) => {
        const href = safeHref(social.href);
        if (!href) return "";
        const label = str(social.label || social.icon || "social");
        return '<li><a href="' + escapeHtml(href) + '" rel="noopener" aria-label="' + escapeHtml(label) + '">' + escapeHtml(label) + "</a></li>";
      }).join("") + "</ul>"
    : "";
  const newsletter = bool(p.newsletter)
    ? '<form class="yc-newsletter" data-yc-newsletter="true" method="post" action="/api/v1/newsletter/subscribe">' +
      '<label for="yc-newsletter-email" class="yc-visually-hidden">Email address</label>' +
      '<input id="yc-newsletter-email" type="email" name="email" required placeholder="you@example.com" autocomplete="email" />' +
      '<button type="submit" class="yc-btn yc-btn-primary">Subscribe</button></form>'
    : "";
  const css =
    ".yc-footer{padding:var(--space-section-y,3rem) 0;}" +
    ".yc-footer-surface{background:var(--color-card);}" +
    ".yc-footer-muted{background:var(--color-muted);}" +
    ".yc-footer-dark{background:#0b0b12;color:#f5f5fa;}" +
    ".yc-footer-gradient{background-image:var(--gradient-mesh,var(--gradient-hero));}" +
    ".yc-footer-inner{display:grid;grid-template-columns:repeat(auto-fit,minmax(12rem,1fr));gap:2rem;}" +
    ".yc-footer-socials{display:flex;gap:1rem;list-style:none;padding:0;}" +
    ".yc-footer-group ul{list-style:none;padding:0;display:flex;flex-direction:column;gap:.5rem;}";
  const inner =
    '<div class="yc-container"><div class="yc-footer-inner">' +
    "<div>" + (str(p.tagline) ? "<p class=\"yc-footer-tagline\">" + escapeHtml(str(p.tagline)) + "</p>" : "") + socialHtml + "</div>" +
    groupHtml +
    "</div>" +
    (newsletter ? '<div class="yc-footer-newsletter">' + newsletter + "</div>" : "") +
    "<p class=\"yc-footer-copyright\">" + copyright + "</p></div>";
  return "<style>" + css + "</style>" + blockShell(block, '<footer class="yc-footer yc-footer-' + background + '">' + inner + "</footer>");
};

export const breadcrumbsRenderer: BlockRenderer = (block, context) => {
  const p = props(block);
  const align = pick(p.align, ["left", "center"], "left");
  const home = bool(p.showHome, true) ? '<li><a href="/">' + escapeHtml(str(p.homeLabel, "Home")) + "</a></li>" : "";
  const trail = (context as RenderContext & { breadcrumbs?: { label: string; href?: string }[] }).breadcrumbs ?? [];
  const rest = trail
    .map((crumb) => "<li>" + (crumb.href ? '<a href="' + escapeHtml(safeHref(crumb.href) ?? "#") + '">' + escapeHtml(crumb.label) + "</a>" : "<span aria-current=\"page\">" + escapeHtml(crumb.label) + "</span>") + "</li>")
    .join("");
  return blockShell(
    block,
    '<nav aria-label="Breadcrumb" class="yc-breadcrumbs yc-align-' + align + '"><ol>' + home + rest + "</ol></nav>",
  );
};

export const tabsRenderer: BlockRenderer = (block, _context, children) => {
  const p = props(block);
  const style = pick(p.style, ["pill", "underline", "boxed"], "pill");
  const items = arr<{ label?: string; id?: string }>(p.items);
  const panels = block.children ?? [];
  const labelledIds = items.map((item, index) => "yc-tab-" + block.id + "-" + (item.id ? String(item.id).replace(/[^a-zA-Z0-9_-]/g, "") : index));
  const tablist = items
    .map((item, index) => '<button type="button" role="tab" id="' + labelledIds[index] + '-tab" aria-controls="' + labelledIds[index] + '" aria-selected="' + (index === 0) + '" tabindex="' + (index === 0 ? "0" : "-1") + '">' + escapeHtml(str(item.label)) + "</button>")
    .join("");
  const body = panels
    .map((panel, index) => '<div role="tabpanel" id="' + (labelledIds[index] ?? labelledIds[0] + "-" + index) + '" aria-labelledby="' + (labelledIds[index] ?? "") + '-tab"' + (index === 0 ? "" : " hidden") + ">" + children(panel) + "</div>")
    .join("");
  const css =
    ".yc-tabs-list{display:flex;gap:.5rem;flex-wrap:wrap;border-bottom:1px solid var(--color-border);}" +
    ".yc-tabs-list button{background:none;border:0;padding:.75rem 1rem;font:inherit;color:var(--color-muted-foreground);cursor:pointer;border-radius:var(--radius);}" +
    ".yc-tabs-list button[aria-selected=true]{color:var(--color-foreground);font-weight:600;}" +
    ".yc-tabs-pill .yc-tabs-list button[aria-selected=true]{background:var(--color-primary);color:var(--color-primary-foreground);}" +
    ".yc-tabs-boxed .yc-tabs-list{border:1px solid var(--color-border);border-radius:var(--radius);padding:.25rem;}" +
    ".yc-tabs-underline .yc-tabs-list button[aria-selected=true]{box-shadow:inset 0 -2px 0 var(--color-primary);border-radius:0;}";
  return "<style>" + css + "</style>" + blockShell(
    block,
    '<div class="yc-tabs"><div class="yc-tabs-list" role="tablist">' + tablist + "</div>" + body + "</div>",
    "yc-tabs-" + style,
  );
};

export const anchorNavRenderer: BlockRenderer = (block) => {
  const p = props(block);
  const items = arr<{ label?: string; anchor?: string; href?: string }>(p.items);
  const title = str(p.title);
  const body = items.length
    ? '<ul>' + items.map((item) => {
        const href = safeHref(item.href ?? (item.anchor ? "#" + item.anchor : undefined));
        return href ? "<li><a href=\"" + escapeHtml(href) + "\">" + escapeHtml(str(item.label)) + "</a></li>" : "";
      }).join("") + "</ul>"
    : "";
  return blockShell(
    block,
    '<nav class="yc-anchor-nav" aria-label="' + escapeHtml(title || "On this page") + '"' + (bool(p.sticky) ? ' style="position:sticky;top:5rem"' : "") + ">" +
      (title ? '<p class="yc-anchor-title">' + escapeHtml(title) + "</p>" : "") + body + "</nav>",
  );
};

export const searchRenderer: BlockRenderer = (block) => {
  const p = props(block);
  const scope = pick(p.scope, ["all", "pages", "collections"], "all");
  return blockShell(
    block,
    '<form class="yc-search" role="search" action="/search" method="get">' +
      '<label class="yc-visually-hidden" for="yc-search-' + block.id + '">Search</label>' +
      '<input id="yc-search-' + block.id + '" type="search" name="q" placeholder="' + escapeHtml(str(p.placeholder, "Search this site")) + '" />' +
      '<input type="hidden" name="scope" value="' + scope + '" />' +
      '<button type="submit">Search</button></form>',
  );
};
