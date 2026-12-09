import type { DesignTokenSet } from "./types";

const COLOR_MAP: Record<string, string> = {
  background: "--color-background",
  foreground: "--color-foreground",
  muted: "--color-muted",
  mutedForeground: "--color-muted-foreground",
  card: "--color-card",
  cardForeground: "--color-card-foreground",
  primary: "--color-primary",
  primaryForeground: "--color-primary-foreground",
  secondary: "--color-secondary",
  secondaryForeground: "--color-secondary-foreground",
  accent: "--color-accent",
  accentForeground: "--color-accent-foreground",
  border: "--color-border",
  input: "--color-input",
  ring: "--color-ring",
  success: "--color-success",
  warning: "--color-warning",
  destructive: "--color-destructive",
  overlay: "--color-overlay",
};

const SPACING_MAP: Record<string, string> = {
  sectionY: "--space-section-y",
  containerMax: "--container-max",
  containerNarrow: "--container-narrow",
  gutter: "--gutter",
  radius: "--radius",
  radiusLarge: "--radius-lg",
};

const EFFECT_MAP: Record<string, string> = {
  shadowSm: "--shadow-sm",
  shadowMd: "--shadow-md",
  shadowLg: "--shadow-lg",
  shadowGlow: "--shadow-glow",
  blur: "--blur",
  transitionFast: "--transition-fast",
  transitionBase: "--transition-base",
};

function customVar(name: string): string | null {
  return /^var\(--[a-z0-9-]{1,60}\)$/i.test(name.trim()) ? name.trim() : null;
}

/**
 * Serialize tokens to a CSS custom-property block. Values are emitted verbatim
 * but are validated at the API boundary (zHexOrTokenColor / allow-lists), so
 * this function never concatenates user-controlled declarations.
 */
export function tokensToCss(tokens: DesignTokenSet, selector = ":root"): string {
  const lines: string[] = [];
  const push = (name: string, value: string | number | undefined) => {
    if (value === undefined || value === null || value === "") return;
    lines.push(`  ${name}: ${value};`);
  };
  for (const [key, cssVar] of Object.entries(COLOR_MAP)) {
    push(cssVar, (tokens.colors as unknown as Record<string, string>)[key]);
  }
  push("--gradient-hero", tokens.gradients.hero);
  push("--gradient-accent", tokens.gradients.accent);
  push("--gradient-mesh", tokens.gradients.mesh);
  push("--font-sans", tokens.typography.fontSans);
  push("--font-display", tokens.typography.fontDisplay);
  push("--font-mono", tokens.typography.fontMono);
  push("--base-size", tokens.typography.baseSize);
  push("--scale-ratio", tokens.typography.scaleRatio);
  push("--heading-weight", tokens.typography.headingWeight);
  push("--body-weight", tokens.typography.bodyWeight);
  push("--line-height", tokens.typography.lineHeight);
  push("--letter-spacing", tokens.typography.letterSpacing);
  for (const [key, cssVar] of Object.entries(SPACING_MAP)) {
    push(cssVar, (tokens.spacing as unknown as Record<string, string>)[key]);
  }
  for (const [key, cssVar] of Object.entries(EFFECT_MAP)) {
    push(cssVar, (tokens.effects as unknown as Record<string, string>)[key]);
  }
  push("--motion-intensity", tokens.motion.intensity);
  push("--motion-enabled", tokens.motion.enabled ? "1" : "0");
  return `${selector} {\n${lines.join("\n")}\n}`;
}

export function tokensToJson(tokens: DesignTokenSet): Record<string, string | number> {
  const flat: Record<string, string | number> = {};
  for (const group of ["colors", "gradients", "typography", "spacing", "effects"] as const) {
    for (const [key, value] of Object.entries(tokens[group])) {
      flat[`${group}.${key}`] = value as string | number;
    }
  }
  flat["motion.intensity"] = tokens.motion.intensity;
  return flat;
}

export function resolveTokenValue(value: string, tokens: DesignTokenSet): string {
  const override = customVar(value);
  return override ?? value;
}

