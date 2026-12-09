import type { ContentBlock } from "@yourcms/shared-types";
import { cx, escapeHtml, safeHref, styleAttr } from "./html";
import { arr, blockShell, bool, num, pick, props, str, type BlockRenderer } from "./blocks-layout";

type RichNode = {
  type?: string;
  text?: string;
  content?: RichNode[];
  marks?: { type?: string; href?: string }[];
  attrs?: Record<string, unknown>;
};

/**
 * Rich text is stored as a portable JSON document (never HTML). Rendering walks
 * the tree and emits escaped text nodes, so pasted markup can never execute.
 */
export function renderRichDocument(node: RichNode | undefined): string {
  if (!node) return "";
  const renderNodes = (nodes: RichNode[] | undefined, marks: { href?: string; bold?: boolean; italic?: boolean; underline?: boolean } = {}): string =>
    (nodes ?? []).map((child) => renderNode(child, marks)).join("");
  const renderNode = (current: RichNode, inherited: { href?: string; bold?: boolean; italic?: boolean; underline?: boolean }): string => {
    const effects = { ...inherited };
    for (const mark of current.marks ?? []) {
      if (mark.type === "bold") effects.bold = true;
      if (mark.type === "italic") effects.italic = true;
      if (mark.type === "underline") effects.underline = true;
      if (mark.type === "link" && mark.href) effects.href = safeHref(mark.href) ?? inherited.href;
    }
    let html = "";
    if (current.type === "text") html = escapeHtml(current.text ?? "");
    else if (current.type === "hardBreak") return "<br />";
    else html = renderNodes(current.content, effects);
    if (effects.bold && !inherited.bold) html = "<strong>" + html + "</strong>";
    if (effects.italic && !inherited.italic) html = "<em>" + html + "</em>";
    if (effects.underline && !inherited.underline) html = "<u>" + html + "</u>";
    if (effects.href && !inherited.href) html = '<a href="' + escapeHtml(effects.href) + '" rel="noopener">' + html + "</a>";
    if (current.type === "paragraph") return "<p>" + html + "</p>";
    if (current.type === "heading") {
      const level = Math.min(6, Math.max(1, num(current.attrs?.level, 2)));
      return "<h" + level + ">" + html + "</h" + level + ">";
    }
    if (current.type === "bulletList") return "<ul>" + html + "</ul>";
    if (current.type === "orderedList") return "<ol>" + html + "</ol>";
    if (current.type === "listItem") return "<li>" + html + "</li>";
    if (current.type === "blockquote") return "<blockquote>" + html + "</blockquote>";
    if (current.type === "codeBlock") return "<pre><code>" + html + "</code></pre>";
    return html;
  };
  return renderNodes([node]);
}

/** Minimal, safe markdown subset for paragraph blocks. */
export function renderInlineMarkdown(text: string): string {
  const escaped = escapeHtml(text);
  return escaped
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_all, label: string, href: string) => {
      const safe = safeHref(href);
      return safe ? '<a href="' + escapeHtml(safe) + '" rel="noopener">' + label + "</a>" : label;
    })
    .replace(/\n/g, "<br />");
}

const TONE_CLASS: Record<string, string> = {
  default: "",
  muted: "yc-tone-muted",
  primary: "yc-tone-primary",
  accent: "yc-tone-accent",
  inverted: "yc-tone-inverted",
};

export const headingRenderer: BlockRenderer = (block) => {
  const p = props(block);
  const level = Math.min(6, Math.max(1, num(p.level, 2)));
  const size = pick(p.size, ["xs", "sm", "md", "lg", "xl", "display"], "lg");
  const weight = pick(p.weight, ["normal", "medium", "semibold", "bold"], "bold");
  const align = pick(p.align, ["left", "center", "right"], "left");
  const tone = pick(p.tone, ["default", "muted", "primary", "accent", "inverted"], "default");
  const text = str(p.text);
  if (!text) return "";
  const tag = "h" + level;
  const inner = bool(p.gradient)
    ? '<span class="yc-gradient-text">' + escapeHtml(text) + "</span>"
    : escapeHtml(text);
  const classes = cx("yc-heading", "yc-heading-" + size, "yc-weight-" + weight, "yc-align-" + align, TONE_CLASS[tone],
    bool(p.gradient) && "yc-gradient-heading", bool(p.underlineAccent) && "yc-underline-accent", bool(p.balance) && "yc-balance");
  return blockShell(block, "<" + tag + ' class="' + classes + '">' + inner + "</" + tag + ">");
};

export const paragraphRenderer: BlockRenderer = (block) => {
  const p = props(block);
  const size = pick(p.size, ["xs", "sm", "md", "lg"], "md");
  const align = pick(p.align, ["left", "center", "right"], "left");
  const tone = pick(p.tone, ["default", "muted", "primary", "accent", "inverted"], "default");
  const text = str(p.text);
  if (!text) return "";
  const html = bool(p.allowMarkdown, true) ? renderInlineMarkdown(text) : escapeHtml(text).replace(/\n/g, "<br />");
  const classes = cx("yc-paragraph", "yc-text-" + size, "yc-align-" + align, TONE_CLASS[tone], bool(p.lead) && "yc-lead");
  return blockShell(block, '<p class="' + classes + '">' + html + "</p>");
};

export const richTextRenderer: BlockRenderer = (block) => {
  const p = props(block);
  const document = p.document as RichNode | undefined;
  const html = renderRichDocument(document);
  if (!html) return "";
  return blockShell(block, '<div class="yc-richtext">' + html + "</div>");
};

export const badgeRenderer: BlockRenderer = (block) => {
  const p = props(block);
  const tone = pick(p.tone, ["neutral", "primary", "accent", "success", "warning"], "neutral");
  const text = str(p.text);
  if (!text) return "";
  const dot = bool(p.dot) ? '<span class="yc-badge-dot" aria-hidden="true"></span>' : "";
  return blockShell(block, '<span class="yc-badge yc-badge-' + tone + '">' + dot + escapeHtml(text) + "</span>");
};

export const quoteRenderer: BlockRenderer = (block, context) => {
  const p = props(block);
  const align = pick(p.align, ["left", "center", "right"], "left");
  const text = str(p.text);
  if (!text) return "";
  const media = typeof p.avatarMediaId === "string" ? context.resolveMedia(p.avatarMediaId) : null;
  const avatar = media
    ? '<img class="yc-quote-avatar" src="' + escapeHtml(media.url) + '" alt="' + escapeHtml(media.alt ?? "") + '" width="48" height="48" loading="lazy" decoding="async" />'
    : "";
  const author = str(p.author);
  const role = str(p.role);
  const cite = author
    ? "<figcaption>" + avatar + '<span class="yc-quote-author">' + escapeHtml(author) + "</span>" +
      (role ? '<span class="yc-quote-role">' + escapeHtml(role) + "</span>" : "") + "</figcaption>"
    : "";
  return blockShell(
    block,
    '<figure class="yc-quote yc-align-' + align + '"><blockquote><p>' + escapeHtml(text) + "</p></blockquote>" + cite + "</figure>",
  );
};

export const listRenderer: BlockRenderer = (block) => {
  const p = props(block);
  const items = arr<{ text?: string; label?: string; href?: string } | string>(p.items);
  if (items.length === 0) return "";
  const ordered = bool(p.ordered);
  const columns = Math.min(4, Math.max(1, num(p.columns, 1)));
  const body = items
    .map((item) => {
      const label = typeof item === "string" ? item : str(item.text ?? item.label);
      if (!label) return "";
      const href = typeof item === "object" ? safeHref(item.href) : undefined;
      const inner = href ? '<a href="' + escapeHtml(href) + '">' + escapeHtml(label) + "</a>" : escapeHtml(label);
      return "<li>" + inner + "</li>";
    })
    .join("");
  const tag = ordered ? "ol" : "ul";
  return blockShell(
    block,
    "<" + tag + ' class="yc-list"' + styleAttr({ gridColumns: columns > 1 ? columns : undefined, display: columns > 1 ? "grid" : undefined }) + ">" + body + "</" + tag + ">",
  );
};

export const blockquoteFallback: BlockRenderer = (block) => blockShell(block, "<div></div>");
