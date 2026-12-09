import type { DesignTokenSet } from "./types";
export declare const baseTokens: DesignTokenSet;
/** Dark counterparts used by the `dark` color scheme and by night themes. */
export declare const darkPalette: {
    background: string;
    foreground: string;
    muted: string;
    mutedForeground: string;
    card: string;
    cardForeground: string;
    border: string;
    input: string;
    overlay: string;
};
export declare function withDarkPalette(tokens: DesignTokenSet): DesignTokenSet;
export declare function mergeTokens(base: DesignTokenSet, overrides: Partial<DesignTokenSet> | null | undefined): DesignTokenSet;
//# sourceMappingURL=defaults.d.ts.map