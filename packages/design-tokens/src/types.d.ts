/**
 * Design tokens are the single source of truth for a site visual identity.
 * Every theme ships a token set; sites may override tokens without editing CSS.
 */
export interface ColorTokens {
    background: string;
    foreground: string;
    muted: string;
    mutedForeground: string;
    card: string;
    cardForeground: string;
    primary: string;
    primaryForeground: string;
    secondary: string;
    secondaryForeground: string;
    accent: string;
    accentForeground: string;
    border: string;
    input: string;
    ring: string;
    success: string;
    warning: string;
    destructive: string;
    overlay: string;
}
export interface GradientTokens {
    hero: string;
    accent: string;
    mesh: string;
}
export interface TypographyTokens {
    fontSans: string;
    fontDisplay: string;
    fontMono: string;
    baseSize: string;
    scaleRatio: number;
    headingWeight: number;
    bodyWeight: number;
    lineHeight: number;
    letterSpacing: string;
}
export interface SpacingTokens {
    sectionY: string;
    containerMax: string;
    containerNarrow: string;
    gutter: string;
    radius: string;
    radiusLarge: string;
}
export interface EffectTokens {
    shadowSm: string;
    shadowMd: string;
    shadowLg: string;
    shadowGlow: string;
    blur: string;
    transitionFast: string;
    transitionBase: string;
}
export interface MotionTokens {
    enabled: boolean;
    defaultPreset: string;
    intensity: "subtle" | "balanced" | "expressive";
}
export interface LayoutTokens {
    headerStyle: "solid" | "transparent" | "glass" | "bordered";
    footerStyle: "muted" | "surface" | "dark" | "gradient";
    cardStyle: "flat" | "elevated" | "bordered" | "glass";
    cornerStyle: "sharp" | "soft" | "round" | "pill";
    density: "compact" | "comfortable" | "spacious";
}
export interface DesignTokenSet {
    id: string;
    name: string;
    mode: "light" | "dark";
    colors: ColorTokens;
    gradients: GradientTokens;
    typography: TypographyTokens;
    spacing: SpacingTokens;
    effects: EffectTokens;
    motion: MotionTokens;
    layout: LayoutTokens;
}
//# sourceMappingURL=types.d.ts.map