/**
 * Low-level, injection-proof HTML primitives shared by every block renderer.
 *
 * Rules enforced here:
 *  - text is always escaped (no raw HTML from content, ever);
 *  - URLs pass an allow-list (http/https/mailto/tel/relative only);
 *  - CSS values pass allow-listed shape checks before reaching a style attribute;
 *  - nothing in this module evaluates content as code.
 */
import type { StyleValues } from "@yourcms/shared-types";

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Escape text destined for an HTML text node or a quoted attribute. */
export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).replace(/[&<>"']/g, (character) => ESCAPES[character] ?? character);
}

const SAFE_HREF = /^(https?:\/\/|mailto:|tel:|\/|#|\.\/|\.\.\/)/i;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;

/** Returns a safe href or undefined. Blocks rendering of javascript:/data: URIs. */
export function safeHref(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim().replace(CONTROL_CHARS, "");
  if (!trimmed || trimmed.length > 2048) return undefined;
  if (!SAFE_HREF.test(trimmed)) return undefined;
  // Reject protocol-relative //evil.example and backslash tricks.
  if (trimmed.startsWith("//") || trimmed.includes("\\")) return undefined;
  return trimmed;
}

/** Media ids resolve to URLs through the resolver supplied by the caller. */
export type MediaResolver = (mediaId: string) => { url: string; alt?: string | null; width?: number | null; height?: number | null } | null;

/**
 * A form field as the renderer sees it: the published definition produced by
 * the API (never client-sent data). Options accept plain strings for
 * backwards compatibility with the legacy renderer contract.
 */
export interface ResolvedFormField {
  key: string;
  label: string;
  type: string;
  required?: boolean;
  placeholder?: string;
  defaultValue?: string;
  helpText?: string;
  minLength?: number;
  maxLength?: number;
  min?: number;
  max?: number;
  options?: Array<string | { label: string; value: string }>;
  pattern?: string;
  errorMessage?: string;
  width?: "full" | "half";
  consentLabel?: string;
  hiddenValue?: string;
}

/**
 * A resolved form for rendering. `publicKey` empty/absent means PREVIEW mode
 * (builder canvas / tokened page previews): the renderer emits no action URL
 * and the trusted form runtime shows a "preview only" notice instead of
 * submitting. `disabled` marks archived forms (static notice, no controls).
 */
export interface ResolvedForm {
  id: string;
  name: string;
  publicKey?: string | null;
  fields: ResolvedFormField[];
  settings?: {
    submitLabel?: string;
    successMessage?: string;
    honeypotField?: string;
    redirectUrl?: string;
  };
  disabled?: boolean;
}

/** A collection field as the renderer sees it (published schema only). */
export interface ResolvedCollectionField {
  fieldKey: string;
  type: string;
  label: string;
  required?: boolean;
  options?: { label: string; value: string }[];
  referenceCollectionId?: string | null;
}

/** A PUBLISHED collection entry as the renderer sees it (ADR-022: drafts never render). */
export interface ResolvedCollectionEntry {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  /** Media id (UUID) or http(s) URL — resolved through the media resolver. */
  image: string | null;
  publishedAt: string | null;
  publishedVersion: number;
  sortOrder: number;
  /** Sanitized published data (fieldKey -> value). */
  data: Record<string, unknown>;
}

/** Collection presentation settings as the renderer sees them. */
export interface ResolvedCollectionSettings {
  titleField?: string;
  slugField?: string;
  excerptField?: string;
  imageField?: string;
  bodyField?: string;
  listLayout?: string;
  listPageSize?: number;
  listColumns?: number;
  listOrderBy?: string;
}

/** A resolved collection for rendering (published entries only). */
export interface ResolvedCollection {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  hasRoutes: boolean;
  settings: ResolvedCollectionSettings;
  fields: ResolvedCollectionField[];
  entries: ResolvedCollectionEntry[];
}

/**
 * The entry a `collection-entry` block renders on a dynamic detail route
 * (/c/:collectionSlug/:entrySlug). Absent on ordinary pages — the renderer
 * then emits nothing publicly, or an explanatory placeholder in the builder.
 */
export interface ResolvedCurrentEntry {
  collectionId: string;
  slug: string;
  title: string;
  excerpt: string;
  image: string | null;
  publishedAt: string | null;
  data: Record<string, unknown>;
}

export interface RenderContext {
  resolveMedia: MediaResolver;
  /** Resolved navigation/menu hrefs for links that point at menus. */
  baseUrl?: string;
  siteName?: string;
  /** Anchor id prefix, keeps multiple instances of a block unique. */
  idPrefix?: string;
  /** Published forms keyed by form id (referenced by form blocks' formId prop). */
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

const CSS_LENGTH = /^(auto|0|inherit|initial|unset|-?\d+(\.\d+)?(px|rem|em|%|vw|vh|vmin|vmax|ch|fr|pt|svh|lvh))$/i;
const CSS_COLOR = /^(#[0-9a-f]{3,8}|(rgb|rgba|hsl|hsla|oklch|oklab|lch|lab|color)\([0-9a-z.,%\s/+-]*\)|[a-z]{3,20}|var\(--[a-z0-9-]{1,60}\))$/i;

export function safeLength(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  return CSS_LENGTH.test(value.trim()) ? value.trim() : undefined;
}

export function safeColor(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!CSS_COLOR.test(trimmed) || /^(expression|javascript|url)$/i.test(trimmed)) return undefined;
  return trimmed;
}

const SHADOW_MAP: Record<string, string> = {
  none: "none",
  xs: "0 1px 2px rgb(0 0 0 / 0.06)",
  sm: "0 1px 3px rgb(0 0 0 / 0.1)",
  md: "0 6px 16px rgb(0 0 0 / 0.12)",
  lg: "0 16px 40px rgb(0 0 0 / 0.16)",
  xl: "0 24px 64px rgb(0 0 0 / 0.22)",
  glow: "0 0 0 1px var(--color-primary), 0 8px 32px rgb(0 0 0 / 0.18)",
};

/**
 * Build a style attribute from controlled StyleValues. Only allow-listed
 * properties are consulted; values must match the expected CSS shape.
 */
export function styleToCss(styles: StyleValues | undefined): string {
  if (!styles) return "";
  const declarations: string[] = [];
  const push = (property: string, value: unknown, kind: "length" | "color" | "raw" = "raw") => {
    if (value === undefined || value === null || value === "") return;
    if (kind === "length") {
      const safe = safeLength(value);
      if (safe) declarations.push(property + ": " + safe);
      return;
    }
    if (kind === "color") {
      const safe = safeColor(value);
      if (safe) declarations.push(property + ": " + safe);
      return;
    }
    declarations.push(property + ": " + String(value));
  };
  const enums = <T extends string>(value: unknown, allowed: readonly T[]): T | undefined =>
    typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : undefined;

  push("display", enums(styles.display, ["block", "flex", "grid", "inline", "inline-block", "none"]));
  push("flex-direction", enums(styles.flexDirection, ["row", "row-reverse", "column", "column-reverse"]));
  push("flex-wrap", enums(styles.flexWrap, ["nowrap", "wrap", "wrap-reverse"]));
  push("justify-content", enums(styles.justifyContent, ["flex-start", "center", "flex-end", "space-between", "space-around", "space-evenly"]));
  push("align-items", enums(styles.alignItems, ["stretch", "flex-start", "center", "flex-end", "baseline"]));
  if (styles.gap) push("gap", styles.gap, typeof styles.gap === "string" && /^\d/.test(styles.gap) ? "length" : "raw");
  if (typeof styles.gridColumns === "number" && Number.isInteger(styles.gridColumns) && styles.gridColumns > 0 && styles.gridColumns <= 12) {
    push("grid-template-columns", "repeat(" + styles.gridColumns + ", minmax(0, 1fr))");
  }
  for (const key of ["width", "minWidth", "maxWidth", "height", "minHeight", "maxHeight", "padding", "margin", "borderRadius", "fontSize", "letterSpacing", "borderWidth"] as const) {
    if (styles[key] === undefined) continue;
    const cssProperty = key.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase());
    const value = styles[key] as string;
    // Shorthand spacing values may contain up to four lengths.
    const parts = value.trim().split(/\s+/);
    if (parts.length <= 4 && parts.every((part) => CSS_LENGTH.test(part))) declarations.push(cssProperty + ": " + parts.join(" "));
  }
  push("color", styles.color, "color");
  push("background-color", styles.backgroundColor, "color");
  push("border-color", styles.borderColor, "color");
  push("border-style", enums(styles.borderStyle, ["none", "solid", "dashed", "dotted"]));
  if (styles.backgroundGradient && /^(linear|radial)-gradient\([^;{}<>@]+\)$/i.test(styles.backgroundGradient.trim())) {
    push("background-image", styles.backgroundGradient.trim());
  }
  if (typeof styles.backgroundImage === "string") {
    const url = styles.backgroundImage.trim();
    // Only same-origin paths and absolute http(s) URLs; never protocol-relative or data:.
    const allowed = /^(https?:\/\/[^\s;'"()]+|\/[^\s;'"()]*)$/i.test(url) && !url.startsWith("//");
    if (allowed) push("background-image", 'url("' + url + '")');
  }
  push("background-size", enums(styles.backgroundSize, ["cover", "contain", "auto"]));
  if (styles.backgroundPosition && /^[a-z%\s\d.+-]+$/i.test(styles.backgroundPosition)) push("background-position", styles.backgroundPosition);
  push("background-repeat", enums(styles.backgroundRepeat, ["no-repeat", "repeat", "repeat-x", "repeat-y"]));
  push("background-attachment", enums(styles.backgroundAttachment, ["scroll", "fixed"]));
  if (styles.boxShadow && SHADOW_MAP[styles.boxShadow]) push("box-shadow", SHADOW_MAP[styles.boxShadow]);
  if (typeof styles.opacity === "number" && styles.opacity >= 0 && styles.opacity <= 1) push("opacity", styles.opacity);
  push("overflow", enums(styles.overflow, ["visible", "hidden", "auto"]));
  push("position", enums(styles.position, ["static", "relative", "sticky"]));
  push("text-align", enums(styles.textAlign, ["left", "center", "right", "justify"]));
  push("text-transform", enums(styles.textTransform, ["none", "uppercase", "lowercase", "capitalize"]));
  if (typeof styles.fontWeight === "number" && styles.fontWeight >= 100 && styles.fontWeight <= 900) push("font-weight", styles.fontWeight);
  if (styles.lineHeight !== undefined && /^\d*(\.\d+)?$|^\d+(\.\d+)?(px|rem|em|%)$/.test(String(styles.lineHeight))) push("line-height", styles.lineHeight);
  if (styles.fontFamily && /^[a-z0-9\s,'"\-]+$/i.test(styles.fontFamily)) push("font-family", styles.fontFamily);
  return declarations.join("; ");
}

export function attr(name: string, value: unknown): string {
  if (value === undefined || value === null || value === false) return "";
  if (value === true) return " " + name;
  return " " + name + '="' + escapeHtml(value) + '"';
}

export function styleAttr(styles: StyleValues | undefined, extra?: StyleValues): string {
  const css = styleToCss(styles);
  const merged = extra ? [css, styleToCss(extra)].filter(Boolean).join("; ") : css;
  return merged ? ' style="' + escapeHtml(merged) + '"' : "";
}

/** Escape a value so it can sit inside a CSS custom-property value. */
export function cssVarValue(value: unknown): string {
  const text = String(value ?? "");
  return /[;{}<>\\]/.test(text) ? "" : text.replace(/"/g, "'");
}

export function cx(...values: Array<string | false | undefined | null>): string {
  return values.filter(Boolean).join(" ");
}
