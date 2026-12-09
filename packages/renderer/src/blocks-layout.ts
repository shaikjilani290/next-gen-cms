import type { ContentBlock, StyleValues } from "@yourcms/shared-types";
import { cx, escapeHtml, safeHref, styleAttr, type RenderContext } from "./html";

/** Render one child block, honouring responsive visibility rules. */
export type ChildRenderer = (block: ContentBlock) => string;

export interface BlockRenderer {
  (block: ContentBlock, context: RenderContext, children: ChildRenderer): string;
}

export function props<T = Record<string, unknown>>(block: ContentBlock): T {
  return (block.props ?? {}) as T;
}

export function str(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : typeof value === "number" ? String(value) : fallback;
}

export function num(value: unknown, fallback: number): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function bool(value: unknown, fallback = false): boolean {
  return typeof value === "boolean" ? value : fallback;
}

export function arr<T = Record<string, unknown>>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

/** One of a fixed set, or the fallback - content can never inject a class. */
export function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

const SPACE: Record<string, string> = { none: "0", sm: "1rem", md: "2rem", lg: "4rem", xl: "6rem" };
const GAP: Record<string, string> = { none: "0", sm: "0.5rem", md: "1rem", lg: "1.5rem", xl: "2.5rem" };

function responsiveClasses(block: ContentBlock): string {
  const hide = block.responsive?.hideOn ?? [];
  return cx(
    hide.includes("base") && "yc-hidden",
    hide.includes("tablet") && "yc-hide-tablet",
    hide.includes("mobile") && "yc-hide-mobile",
  );
}

function responsiveStyle(block: ContentBlock): string {
  const tablet = styleAttr(undefined, block.responsive?.tablet as StyleValues | undefined);
  const mobile = styleAttr(undefined, block.responsive?.mobile as StyleValues | undefined);
  if (!tablet && !mobile) return "";
  const parts: string[] = [];
  if (tablet) parts.push("@media (max-width: 1024px){" + tablet.trim() + "}");
  if (mobile) parts.push("@media (max-width: 640px){" + mobile.trim() + "}");
  return parts.join("");
}

/**
 * Shared wrapper applied to every block: id, classes, controlled inline styles
 * and the animation data attributes consumed by the animation engine.
 */
export function blockShell(
  block: ContentBlock,
  inner: string,
  extraClass?: string,
  extraStyle?: StyleValues,
): string {
  const id = "yc-" + block.id.replace(/[^a-zA-Z0-9_-]/g, "");
  const classes = cx("yc-block", "yc-" + block.type, extraClass, responsiveClasses(block));
  const anim = block.animation
    ? ' data-anim="' + escapeHtml(block.animation.preset ?? "") + '" data-anim-trigger="' + escapeHtml(block.animation.trigger ?? "on-scroll") + '"'
    : "";
  const media = responsiveStyle(block);
  const styleTag = media ? "<style>" + media.replace(/<\/style/gi, "") + "</style>" : "";
  return (
    "<div id=\"" + id + "\" class=\"" + classes + "\"" + styleAttr(block.styles, extraStyle) + anim + ">" +
    inner +
    "</div>" +
    styleTag
  );
}

// ------------------------------------------------------------------ layout

export const sectionRenderer: BlockRenderer = (block, _context, children) => {
  const p = props(block);
  const width = pick(p.container, ["boxed", "full", "narrow"], "boxed");
  const paddingY = pick(p.paddingY, ["none", "sm", "md", "lg", "xl"], "md");
  const background = pick(p.background, ["none", "surface", "muted", "primary", "accent", "gradient"], "none");
  const columns = pick(p.columns, ["auto", "1", "2", "3", "4", "6", "12"], "auto");
  const gap = pick(p.gap, ["none", "sm", "md", "lg", "xl"], "md");
  const inner = children
    ? (block.children ?? []).map((child) => children(child)).join("")
    : "";
  const grid = columns === "auto" ? "" : ' style="display:grid;grid-template-columns:repeat(' + columns + ',minmax(0,1fr));"';
  const innerCss: StyleValues = { gap: GAP[gap], display: columns === "auto" ? undefined : "grid" };
  const customBackground = typeof p.customBackgroundColor === "string" && /^#|^rgb|^hsl|^oklch|^var\(/.test(p.customBackgroundColor)
    ? { backgroundColor: p.customBackgroundColor }
    : undefined;
  const body =
    '<div class="yc-container yc-container-' + width + '"' + styleAttr({ paddingTop: SPACE[paddingY], paddingBottom: SPACE[paddingY] }) + ">" +
    '<div class="yc-section-inner"' + styleAttr(innerCss) + grid.replace('style="', "data-grid ") + ">" +
    inner +
    "</div></div>";
  return blockShell(block, body, "yc-bg-" + background + (bool(p.divider) ? " yc-has-divider" : ""), {
    ...(customBackground ?? {}),
    ...(bool(p.reverseOnMobile) ? {} : {}),
  });
};

export const containerRenderer: BlockRenderer = (block, _context, children) => {
  const p = props(block);
  const direction = pick(p.direction, ["column", "row"], "column");
  const align = pick(p.align, ["start", "center", "end", "stretch"], "start");
  const gap = pick(p.gap, ["none", "sm", "md", "lg", "xl"], "md");
  const alignMap: Record<string, string> = { start: "flex-start", center: "center", end: "flex-end", stretch: "stretch" };
  const inner = (block.children ?? []).map((child) => children(child)).join("");
  return blockShell(
    block,
    '<div class="yc-container" style="display:flex;flex-direction:' + direction + ";align-items:" + alignMap[align] + ";" +
      styleAttr({ gap: GAP[gap] }).replace(' style="', "") +
      '">' + inner + "</div>",
  );
};

export const gridRenderer: BlockRenderer = (block, _context, children) => {
  const p = props(block);
  const base = Math.min(12, Math.max(1, num(p["columns.base"], 3)));
  const tablet = Math.min(12, Math.max(1, num(p["columns.tablet"], Math.min(base, 2))));
  const mobile = Math.min(12, Math.max(1, num(p["columns.mobile"], 1)));
  const gap = pick(p.gap, ["none", "sm", "md", "lg", "xl"], "md");
  const inner = (block.children ?? []).map((child) => children(child)).join("");
  const css =
    ".yc-grid-" + block.id + "{display:grid;grid-template-columns:repeat(" + base + ",minmax(0,1fr));gap:" + GAP[gap] + ";}" +
    "@media (max-width:1024px){.yc-grid-" + block.id + "{grid-template-columns:repeat(" + tablet + ",minmax(0,1fr));}}" +
    "@media (max-width:640px){.yc-grid-" + block.id + "{grid-template-columns:repeat(" + mobile + ",minmax(0,1fr));}}";
  return (
    '<style>' + css + "</style>" +
    blockShell(block, "<div class=\"yc-grid-" + block.id + "\">" + inner + "</div>")
  );
};

export const columnsRenderer: BlockRenderer = (block, _context, children) => {
  const p = props(block);
  const ratio = pick(p.ratio, ["equal", "sidebar-left", "sidebar-right", "wide-left", "wide-right"], "equal");
  const template =
    ratio === "sidebar-left" ? "minmax(0,1fr) minmax(0,2.4fr)" :
    ratio === "sidebar-right" ? "minmax(0,2.4fr) minmax(0,1fr)" :
    ratio === "wide-left" ? "minmax(0,1.6fr) minmax(0,1fr)" :
    ratio === "wide-right" ? "minmax(0,1fr) minmax(0,1.6fr)" : "repeat(2,minmax(0,1fr))";
  const gap = pick(p.gap, ["none", "sm", "md", "lg", "xl"], "md");
  const align = pick(p.align, ["top", "center", "bottom"], "top");
  const inner = (block.children ?? []).map((child) => children(child)).join("");
  const css =
    ".yc-columns-" + block.id + "{display:grid;grid-template-columns:" + template + ";gap:" + GAP[gap] + ";align-items:" + align + ";}" +
    "@media (max-width:768px){.yc-columns-" + block.id + "{grid-template-columns:minmax(0,1fr);}}";
  return '<style>' + css + "</style>" + blockShell(block, "<div class=\"yc-columns-" + block.id + "\">" + inner + "</div>");
};

export const spacerRenderer: BlockRenderer = (block) => {
  const p = props(block);
  const height = /^\d+(\.\d+)?(px|rem|vh)$/.test(str(p.height, "4rem")) ? str(p.height, "4rem") : "4rem";
  return blockShell(block, "", bool(p.showOnMobile, true) ? "" : "yc-hide-mobile", { height });
};

export const dividerRenderer: BlockRenderer = (block) => {
  const p = props(block);
  const style = pick(p.style, ["solid", "dashed", "dotted", "gradient"], "solid");
  const label = str(p.label);
  const thickness = /^\d+px$/.test(str(p.thickness)) ? str(p.thickness) : "1px";
  const spacing = /^\d+(\.\d+)?(px|rem)$/.test(str(p.spacing)) ? str(p.spacing) : "2rem";
  return blockShell(
    block,
    '<div class="yc-divider yc-divider-' + style + '" role="separator"' +
      (label ? ' aria-label="' + escapeHtml(label) + '"' : "") +
      styleAttr({ marginTop: spacing, marginBottom: spacing, borderWidth: thickness, borderColor: typeof p.color === "string" ? p.color : undefined }) +
      "></div>",
  );
};

export const cardRenderer: BlockRenderer = (block, _context, children) => {
  const p = props(block);
  const padding = pick(p.padding, ["none", "sm", "md", "lg", "xl"], "md");
  const radius = pick(p.radius, ["none", "sm", "md", "lg", "xl", "full"], "lg");
  const shadow = pick(p.shadow, ["none", "sm", "md", "lg"], "sm");
  const background = pick(p.background, ["surface", "muted", "primary", "accent", "gradient", "glass"], "surface");
  const align = pick(p.align, ["start", "center", "end"], "start");
  const href = safeHref(p.href);
  const inner = (block.children ?? []).map((child) => children(child)).join("");
  const css =
    ".yc-card{padding:" + SPACE[padding] + ";border-radius:var(--radius-" + radius + ",var(--radius));box-shadow:var(--shadow-" + shadow + ",none);" +
    "display:flex;flex-direction:column;align-items:" + (align === "center" ? "center" : align === "end" ? "flex-end" : "flex-start") + ";text-align:" + align + ";cursor:" + (href ? "pointer" : "auto") + ";}" +
    ".yc-card-surface{background:var(--color-card);}" + ".yc-card-muted{background:var(--color-muted);}" +
    ".yc-card-primary{background:var(--color-primary);color:var(--color-primary-foreground);}" +
    ".yc-card-accent{background:var(--color-accent);}" +
    ".yc-card-gradient{background-image:var(--gradient-mesh,var(--gradient-hero));}" +
    ".yc-card-glass{background:color-mix(in oklab,var(--color-card) 70%,transparent);backdrop-filter:blur(12px);}";
  const body = href
    ? '<a class="yc-card yc-card-' + background + '" href="' + escapeHtml(href) + '"' + (p.href && /^https?:/i.test(href) ? ' rel="noopener"' : "") + ">" + inner + "</a>"
    : '<div class="yc-card yc-card-' + background + (bool(p.border) ? " yc-card-bordered" : "") + '">' + inner + "</div>";
  return "<style>" + css + "</style>" + blockShell(block, body);
};
