import { cx, escapeHtml, safeHref, styleAttr, type RenderContext } from "./html";
import { arr, blockShell, bool, num, pick, props, str, type BlockRenderer } from "./blocks-layout";

const RATIO: Record<string, string> = {
  "1:1": "1 / 1",
  "4:3": "4 / 3",
  "3:2": "3 / 2",
  "16:9": "16 / 9",
  "21:9": "21 / 9",
  "3:4": "3 / 4",
  "9:16": "9 / 16",
};

function mediaImg(
  context: RenderContext,
  mediaId: unknown,
  options: { alt?: string; className?: string; loading?: "lazy" | "eager"; sizes?: string } = {},
): { html: string; resolved: ReturnType<RenderContext["resolveMedia"]> } {
  const resolved = typeof mediaId === "string" && mediaId ? context.resolveMedia(mediaId) : null;
  if (!resolved) return { html: "", resolved: null };
  const alt = options.alt !== undefined ? options.alt : resolved.alt ?? "";
  const dimensions =
    (resolved.width ? ' width="' + resolved.width + '"' : "") +
    (resolved.height ? ' height="' + resolved.height + '"' : "");
  const html =
    '<img class="' + (options.className ?? "yc-img") + '" src="' + escapeHtml(resolved.url) + '" alt="' + escapeHtml(alt) + '"' +
    dimensions +
    ' loading="' + (options.loading ?? "lazy") + '" decoding="async"' +
    (options.sizes ? ' sizes="' + escapeHtml(options.sizes) + '"' : "") +
    " />";
  return { html, resolved };
}

export const imageRenderer: BlockRenderer = (block, context) => {
  const p = props(block);
  const { html } = mediaImg(context, p.mediaId, { alt: str(p.alt), loading: bool(p.priority) ? "eager" : "lazy" });
  if (!html) return "";
  const ratio = pick(p.ratio, ["auto", "1:1", "4:3", "3:2", "16:9", "21:9", "3:4", "9:16"], "auto");
  const radius = pick(p.radius, ["none", "sm", "md", "lg", "xl", "full"], "md");
  const fit = pick(p.fit, ["cover", "contain"], "cover");
  const shadow = pick(p.shadow, ["none", "sm", "md", "lg"], "none");
  const overlay = pick(p.overlay, ["none", "dark", "gradient"], "none");
  const css =
    ".yc-image{position:relative;overflow:hidden;border-radius:var(--radius-" + radius + ",var(--radius));box-shadow:" + (shadow === "none" ? "none" : "var(--shadow-" + shadow + ")") + ";}" +
    ".yc-image img{display:block;width:100%;height:" + (ratio === "auto" ? "auto" : "100%") + ";object-fit:" + fit + ";}" +
    (ratio === "auto" ? "" : ".yc-image-frame{aspect-ratio:" + RATIO[ratio] + ";}") +
    (overlay === "none" ? "" : ".yc-image-overlay{position:absolute;inset:0;background:" + (overlay === "dark" ? "rgb(0 0 0 / 0.35)" : "linear-gradient(to top, rgb(0 0 0 / 0.5), transparent)") + ";pointer-events:none;}") +
    ".yc-image-hover img{transition:transform .4s ease;}.yc-image-hover:hover img{transform:scale(1.04);}";
  const href = safeHref(p.link);
  const frame =
    '<div class="yc-image-frame">' + html + (overlay !== "none" ? '<span class="yc-image-overlay"></span>' : "") + "</div>";
  const body = href
    ? '<a class="yc-image-link" href="' + escapeHtml(href) + '"' + (/^https?:/i.test(href) ? ' rel="noopener"' : "") + ">" + frame + "</a>"
    : frame;
  const caption = str(p.caption);
  const figure =
    "<figure class=\"yc-figure\">" + body + (caption ? "<figcaption>" + escapeHtml(caption) + "</figcaption>" : "") + "</figure>";
  return "<style>" + css + "</style>" + blockShell(block, figure, cx(bool(p.zoomOnHover) && "yc-image-hover", "yc-image"));
};

export const galleryRenderer: BlockRenderer = (block, context) => {
  const p = props(block);
  const items = arr<{ mediaId?: string; caption?: string; alt?: string }>(p.items);
  const images = items
    .map((item) => mediaImg(context, item.mediaId ?? (item as unknown as string), { alt: str(item.alt ?? item.caption) }).html)
    .filter(Boolean);
  if (images.length === 0) return "";
  const columns = Math.min(6, Math.max(1, num(p["columns.base"], 3)));
  const radius = pick(p.radius, ["none", "sm", "md", "lg", "xl"], "md");
  const css =
    ".yc-gallery{display:grid;grid-template-columns:repeat(" + columns + ",minmax(0,1fr));gap:var(--gutter,1rem);}" +
    ".yc-gallery img{width:100%;height:100%;object-fit:cover;border-radius:var(--radius-" + radius + ",var(--radius));display:block;}" +
    "@media (max-width:640px){.yc-gallery{grid-template-columns:repeat(2,minmax(0,1fr));}}";
  const body = images
    .map((html, index) => "<figure>" + html + (items[index]?.caption ? "<figcaption>" + escapeHtml(items[index].caption) + "</figcaption>" : "") + "</figure>")
    .join("");
  const heading = str(p.heading);
  return "<style>" + css + "</style>" + blockShell(block, (heading ? "<h2>" + escapeHtml(heading) + "</h2>" : "") + '<div class="yc-gallery">' + body + "</div>");
};

export const videoRenderer: BlockRenderer = (block, context) => {
  const p = props(block);
  const provider = pick(p.provider, ["upload", "youtube", "vimeo"], "upload");
  const ratio = pick(p.ratio, ["16:9", "4:3", "1:1", "9:16"], "16:9");
  const poster = mediaImg(context, p.posterMediaId, { className: "yc-video-poster" });
  const attrs = [
    bool(p.autoplay) ? "autoplay" : "",
    bool(p.muted) || bool(p.autoplay) ? "muted" : "",
    bool(p.loop) ? "loop" : "",
    bool(p.controls, true) ? "controls" : "",
    "playsinline",
    "preload=\"metadata\"",
    'poster="' + escapeHtml(poster.resolved?.url ?? "") + '"',
  ].filter(Boolean).join(" ");
  let body = "";
  if (provider === "upload") {
    const file = mediaImg(context, p.mediaId);
    if (!file.resolved) return "";
    body = '<video class="yc-video" src="' + escapeHtml(file.resolved.url) + '" ' + attrs + "></video>";
  } else {
    // External providers: only constructed embed URLs, never raw iframe markup from content.
    const raw = str(p.src);
    const idMatch = provider === "youtube"
      ? raw.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/))([A-Za-z0-9_-]{6,20})/)
      : raw.match(/vimeo\.com\/(?:video\/)?(\d{5,12})/);
    if (!idMatch) return "";
    const embed =
      provider === "youtube"
        ? "https://www.youtube-nocookie.com/embed/" + idMatch[1] + "?rel=0"
        : "https://player.vimeo.com/video/" + idMatch[1];
    body = '<iframe class="yc-video" src="' + escapeHtml(embed) + '" title="Embedded video" loading="lazy" allowfullscreen allow="autoplay; encrypted-media; picture-in-picture"></iframe>';
  }
  return blockShell(
    block,
    '<div class="yc-video-frame"' + styleAttr({}) + ' data-ratio="' + RATIO[ratio] + '">' + body + "</div>",
  );
};

export const logoCloudRenderer: BlockRenderer = (block, context) => {
  const p = props(block);
  const logos = arr<{ mediaId?: string; name?: string; href?: string }>(p.logos);
  if (logos.length === 0) return "";
  const columns = Math.min(8, Math.max(1, num(p.columns, 4)));
  const body = logos
    .map((logo) => {
      const image = mediaImg(context, logo.mediaId, { alt: str(logo.name) }).html;
      const inner = image || "<span>" + escapeHtml(str(logo.name)) + "</span>";
      const href = safeHref(logo.href);
      return "<li>" + (href ? '<a href="' + escapeHtml(href) + '" rel="noopener">' + inner + "</a>" : inner) + "</li>";
    })
    .join("");
  const css =
    ".yc-logo-cloud{display:grid;grid-template-columns:repeat(" + columns + ",minmax(0,1fr));gap:2rem;align-items:center;list-style:none;padding:0;}" +
    ".yc-logo-cloud img{max-height:40px;width:auto;margin:0 auto;display:block;}" +
    (bool(p.grayscale) ? ".yc-logo-cloud img{filter:grayscale(1);opacity:.7;transition:opacity .2s;}.yc-logo-cloud a:hover img{filter:none;opacity:1;}" : "");
  return "<style>" + css + "</style>" + blockShell(block, (str(p.heading) ? "<h2>" + escapeHtml(str(p.heading)) + "</h2>" : "") + '<ul class="yc-logo-cloud">' + body + "</ul>");
};
