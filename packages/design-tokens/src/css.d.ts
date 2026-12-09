import type { DesignTokenSet } from "./types";
/**
 * Serialize tokens to a CSS custom-property block. Values are emitted verbatim
 * but are validated at the API boundary (zHexOrTokenColor / allow-lists), so
 * this function never concatenates user-controlled declarations.
 */
export declare function tokensToCss(tokens: DesignTokenSet, selector?: string): string;
export declare function tokensToJson(tokens: DesignTokenSet): Record<string, string | number>;
export declare function resolveTokenValue(value: string, tokens: DesignTokenSet): string;
//# sourceMappingURL=css.d.ts.map