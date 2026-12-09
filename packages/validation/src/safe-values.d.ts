import { z } from "zod";
/**
 * Only same-origin or explicitly relative URLs may be used inside CSS.
 * External URLs are rejected outright (SSRF / tracking protection).
 */
export declare function isSafeCssUrlValue(raw: string): boolean;
export declare function assertSafeCssValue(value: string, allowUrls?: boolean): boolean;
export declare const zCssLength: z.ZodEffects<z.ZodString, string, string>;
export declare const zCssSpacing: z.ZodEffects<z.ZodString, string, string>;
export declare const zHexOrTokenColor: z.ZodEffects<z.ZodString, string, string>;
export declare const zSafeUrl: z.ZodEffects<z.ZodString, string, string>;
/** Links may be relative, mailto, tel, http(s) — anything else is rejected. */
export declare function isSafeLink(value: string): boolean;
/** Monday-style URLs used by the external providers plugin (controlled host list). */
export declare function isAllowedEmbedUrl(value: string, allowedHosts: string[]): boolean;
//# sourceMappingURL=safe-values.d.ts.map