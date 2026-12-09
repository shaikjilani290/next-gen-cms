"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.zSafeUrl = exports.zHexOrTokenColor = exports.zCssSpacing = exports.zCssLength = void 0;
exports.isSafeCssUrlValue = isSafeCssUrlValue;
exports.assertSafeCssValue = assertSafeCssValue;
exports.isSafeLink = isSafeLink;
exports.isAllowedEmbedUrl = isAllowedEmbedUrl;
const zod_1 = require("zod");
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
function isSafeCssUrlValue(raw) {
    const trimmed = raw.trim();
    if (!trimmed)
        return false;
    if (/^\/(?!\/)/.test(trimmed))
        return true;
    if (/^\.\//.test(trimmed) || /^\.\.\//.test(trimmed))
        return true;
    if (/^[\w./-]+(\.(png|jpe?g|webp|gif|svg|avif|ico))$/i.test(trimmed))
        return true;
    return false;
}
function assertSafeCssValue(value, allowUrls = false) {
    if (typeof value !== "string")
        return false;
    if (value.length > 500)
        return false;
    if (FORBIDDEN.test(value))
        return false;
    if (/[\u0000-\u001f]/.test(value))
        return false;
    const urls = [...value.matchAll(URL_FUNCTION)];
    for (const match of urls) {
        if (!allowUrls)
            return false;
        const target = (match[1] ?? "").replace(/^["']|["']$/g, "").trim();
        if (!isSafeCssUrlValue(target))
            return false;
    }
    return true;
}
const cssLength = /^(auto|0|inherit|initial|unset|-?\d+(\.\d+)?(px|rem|em|%|vw|vh|vmin|vmax|ch|fr|pt|svh|lvh))$/i;
exports.zCssLength = zod_1.z
    .string()
    .max(40)
    .refine((value) => cssLength.test(value.trim()), { message: "Unsupported CSS length value" });
exports.zCssSpacing = zod_1.z
    .string()
    .max(80)
    .refine((value) => {
    const parts = value.trim().split(/\s+/);
    return parts.length >= 1 && parts.length <= 4 && parts.every((part) => cssLength.test(part));
}, { message: "Spacing must contain 1-4 CSS length values" });
exports.zHexOrTokenColor = zod_1.z
    .string()
    .max(80)
    .refine((value) => {
    const trimmed = value.trim();
    if (/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(trimmed))
        return true;
    if (/^(rgb|rgba|hsl|hsla)\([0-9.,%\s/]+(deg)?\)$/i.test(trimmed))
        return true;
    if (/^[a-z]{3,20}$/i.test(trimmed) && !/^(expression|javascript|url)$/i.test(trimmed))
        return true;
    return /^var\(--[a-z0-9-]{1,60}\)$/i.test(trimmed);
}, { message: "Unsupported color value" });
exports.zSafeUrl = zod_1.z
    .string()
    .max(2048)
    .refine((value) => isSafeLink(value), { message: "Unsupported URL" });
/** Links may be relative, mailto, tel, http(s) — anything else is rejected. */
function isSafeLink(value) {
    const trimmed = value.trim();
    if (!trimmed)
        return false;
    if (/^(:?\/\/|[a-z][a-z0-9+.-]*:)/i.test(trimmed)) {
        return /^(https?:\/\/|mailto:|tel:)/i.test(trimmed);
    }
    return /^(\/|#|\.\/|\.\.\/|[\w-]+(\/[\w-.~%#?=&+]*)?$)/.test(trimmed);
}
/** Monday-style URLs used by the external providers plugin (controlled host list). */
function isAllowedEmbedUrl(value, allowedHosts) {
    try {
        const url = new URL(value);
        if (url.protocol !== "https:" && url.protocol !== "http:")
            return false;
        return allowedHosts.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
    }
    catch {
        return false;
    }
}
//# sourceMappingURL=safe-values.js.map