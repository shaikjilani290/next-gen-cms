import { z } from "zod";

/**
 * Allow-list CSS value validation. Styles are generated from JSON, so every
 * value must be a plain literal we understand: no `url()` to external hosts,
 * no `expression()`, no `javascript:`, no `var(--x, ...)` nesting surprises,
 * no semicolons/braces (style-injection), and a bounded length.
 */
const FORBIDDEN = /(javascript:|expression\s*\(|@import|behavior\s*:|binding\s*\(|\\|<|>|;|\{|\}|\/\*|\)\s*[,;]?\s*\w+\s*\()/i;

const URL_FUNCTION = /url\(([^)]*)\)/gi;

/**
 * Only same-origin or explicitly relative URLs may be used inside CSS.
 * External URLs are rejected outright (SSRF / tracking protection).
 */
export function isSafeCssUrlValue(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (/^\/(?!\/)/.test(trimmed)) return true;
  if (/^\.\//.test(trimmed) || /^\.\.\//.test(trimmed)) return true;
  if (/^[\w./-]+(\.(png|jpe?g|webp|gif|svg|avif|ico))$/i.test(trimmed)) return true;
  return false;
}

export function assertSafeCssValue(value: string, allowUrls = false): boolean {
  if (typeof value !== "string") return false;
  if (value.length > 500) return false;
  if (FORBIDDEN.test(value)) return false;
  if (/[\u0000-\u001f]/.test(value)) return false;
  const urls = [...value.matchAll(URL_FUNCTION)];
  for (const match of urls) {
    if (!allowUrls) return false;
    const target = (match[1] ?? "").replace(/^["']|["']$/g, "").trim();
    if (!isSafeCssUrlValue(target)) return false;
  }
  return true;
}

const cssLength =
  /^(auto|0|inherit|initial|unset|-?\d+(\.\d+)?(px|rem|em|%|vw|vh|vmin|vmax|ch|fr|pt|svh|lvh))$/i;

export const zCssLength = z
  .string()
  .max(40)
  .refine((value) => cssLength.test(value.trim()), { message: "Unsupported CSS length value" });

export const zCssSpacing = z
  .string()
  .max(80)
  .refine((value) => {
    const parts = value.trim().split(/\s+/);
    return parts.length >= 1 && parts.length <= 4 && parts.every((part) => cssLength.test(part));
  }, { message: "Spacing must contain 1-4 CSS length values" });

export const zHexOrTokenColor = z
  .string()
  .max(80)
  .refine((value) => {
    const trimmed = value.trim();
    if (/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(trimmed)) return true;
    // Functional colors: legacy rgb/hsl plus the modern space-separated syntax.
    if (/^(rgb|rgba|hsl|hsla|oklch|oklab|lch|lab|color)\([0-9a-z.,%\s/+-]*\)$/i.test(trimmed)) return true;
    if (/^[a-z]{3,20}$/i.test(trimmed) && !/^(expression|javascript|url)$/i.test(trimmed)) return true;
    return /^var\(--[a-z0-9-]{1,60}\)$/i.test(trimmed);
  }, { message: "Unsupported color value" });

export const zSafeUrl = z
  .string()
  .max(2048)
  .refine((value) => isSafeLink(value), { message: "Unsupported URL" });

/** Links may be relative, mailto, tel, http(s) — anything else is rejected. */
export function isSafeLink(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (/^(:?\/\/|[a-z][a-z0-9+.-]*:)/i.test(trimmed)) {
    return /^(https?:\/\/|mailto:|tel:)/i.test(trimmed);
  }
  return /^(\/|#|\.\/|\.\.\/|[\w-]+(\/[\w-.~%#?=&+]*)?$)/.test(trimmed);
}

/** Monday-style URLs used by the external providers plugin (controlled host list). */
export function isAllowedEmbedUrl(value: string, allowedHosts: string[]): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return false;
    return allowedHosts.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
  } catch {
    return false;
  }
}

