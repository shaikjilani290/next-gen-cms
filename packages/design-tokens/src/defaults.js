"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.darkPalette = exports.baseTokens = void 0;
exports.withDarkPalette = withDarkPalette;
exports.mergeTokens = mergeTokens;
const FONTS = {
    sans: "var(--font-sans)",
    display: "var(--font-display)",
    mono: "var(--font-mono)",
};
exports.baseTokens = {
    id: "base",
    name: "Base tokens",
    mode: "light",
    colors: {
        background: "oklch(0.99 0 0)",
        foreground: "oklch(0.18 0.01 265)",
        muted: "oklch(0.96 0.005 265)",
        mutedForeground: "oklch(0.5 0.01 265)",
        card: "oklch(1 0 0)",
        cardForeground: "oklch(0.18 0.01 265)",
        primary: "oklch(0.55 0.19 262)",
        primaryForeground: "oklch(0.99 0 0)",
        secondary: "oklch(0.63 0.17 25)",
        secondaryForeground: "oklch(0.99 0 0)",
        accent: "oklch(0.7 0.16 165)",
        accentForeground: "oklch(0.16 0.02 165)",
        border: "oklch(0.9 0.005 265)",
        input: "oklch(0.93 0.005 265)",
        ring: "oklch(0.55 0.19 262)",
        success: "oklch(0.62 0.16 150)",
        warning: "oklch(0.75 0.15 75)",
        destructive: "oklch(0.58 0.22 27)",
        overlay: "oklch(0.15 0.01 265 / 0.6)",
    },
    gradients: {
        hero: "linear-gradient(135deg, var(--color-primary) 0%, var(--color-secondary) 100%)",
        accent: "linear-gradient(90deg, var(--color-accent) 0%, var(--color-primary) 100%)",
        mesh: "radial-gradient(at 20% 20%, var(--color-primary) 0px, transparent 50%), radial-gradient(at 80% 30%, var(--color-secondary) 0px, transparent 50%), radial-gradient(at 50% 80%, var(--color-accent) 0px, transparent 50%)",
    },
    typography: {
        fontSans: FONTS.sans,
        fontDisplay: FONTS.display,
        fontMono: FONTS.mono,
        baseSize: "16px",
        scaleRatio: 1.25,
        headingWeight: 700,
        bodyWeight: 400,
        lineHeight: 1.6,
        letterSpacing: "-0.01em",
    },
    spacing: {
        sectionY: "5rem",
        containerMax: "80rem",
        containerNarrow: "48rem",
        gutter: "1.5rem",
        radius: "0.75rem",
        radiusLarge: "1.5rem",
    },
    effects: {
        shadowSm: "0 1px 2px 0 rgb(0 0 0 / 0.06), 0 1px 3px 0 rgb(0 0 0 / 0.1)",
        shadowMd: "0 4px 6px -1px rgb(0 0 0 / 0.08), 0 2px 4px -2px rgb(0 0 0 / 0.06)",
        shadowLg: "0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)",
        shadowGlow: "0 0 40px -10px var(--color-primary)",
        blur: "16px",
        transitionFast: "150ms cubic-bezier(0.4, 0, 0.2, 1)",
        transitionBase: "250ms cubic-bezier(0.4, 0, 0.2, 1)",
    },
    motion: { enabled: true, defaultPreset: "fade-in", intensity: "balanced" },
    layout: { headerStyle: "solid", footerStyle: "muted", cardStyle: "flat", cornerStyle: "soft", density: "comfortable" },
};
/** Dark counterparts used by the `dark` color scheme and by night themes. */
exports.darkPalette = {
    background: "oklch(0.16 0.01 265)",
    foreground: "oklch(0.97 0.005 265)",
    muted: "oklch(0.22 0.012 265)",
    mutedForeground: "oklch(0.72 0.01 265)",
    card: "oklch(0.2 0.012 265)",
    cardForeground: "oklch(0.97 0.005 265)",
    border: "oklch(0.3 0.012 265)",
    input: "oklch(0.28 0.012 265)",
    overlay: "oklch(0.05 0 0 / 0.7)",
};
function withDarkPalette(tokens) {
    return {
        ...tokens,
        id: `${tokens.id}-dark`,
        name: `${tokens.name} (dark)`,
        mode: "dark",
        colors: { ...tokens.colors, ...exports.darkPalette },
    };
}
function mergeTokens(base, overrides) {
    if (!overrides)
        return base;
    return {
        ...base,
        ...overrides,
        colors: { ...base.colors, ...(overrides.colors ?? {}) },
        gradients: { ...base.gradients, ...(overrides.gradients ?? {}) },
        typography: { ...base.typography, ...(overrides.typography ?? {}) },
        spacing: { ...base.spacing, ...(overrides.spacing ?? {}) },
        effects: { ...base.effects, ...(overrides.effects ?? {}) },
        motion: { ...base.motion, ...(overrides.motion ?? {}) },
        layout: { ...base.layout, ...(overrides.layout ?? {}) },
    };
}
//# sourceMappingURL=defaults.js.map