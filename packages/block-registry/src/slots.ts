/**
 * Theme slots are the named insertion points a theme layout exposes. Pages can
 * be inserted into any slot along with the blocks written on the page body.
 */
export const THEME_SLOTS = ["header", "main", "sidebar", "footer"] as const;
export type ThemeSlot = (typeof THEME_SLOTS)[number];

export const SLOT_LABELS: Record<ThemeSlot, string> = {
  header: "Header",
  main: "Main content",
  sidebar: "Sidebar",
  footer: "Footer",
};

