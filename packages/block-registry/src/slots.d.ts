/**
 * Theme slots are the named insertion points a theme layout exposes. Pages can
 * be inserted into any slot along with the blocks written on the page body.
 */
export declare const THEME_SLOTS: readonly ["header", "main", "sidebar", "footer"];
export type ThemeSlot = (typeof THEME_SLOTS)[number];
export declare const SLOT_LABELS: Record<ThemeSlot, string>;
//# sourceMappingURL=slots.d.ts.map