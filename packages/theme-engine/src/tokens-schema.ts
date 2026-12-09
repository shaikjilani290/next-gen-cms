import { z } from "zod";
import { zHexOrTokenColor } from "@yourcms/validation";

// linear-gradient(...) / radial-gradient(...) only; braces, semicolons and at-rules are rejected.
const GRADIENT_RE = /^(linear|radial)-gradient\([^;{}<>@]+\)$/i;

const gradient = z
  .string()
  .max(600)
  .refine((value) => GRADIENT_RE.test(value.trim().replace(/\s+/g, " ")), "Unsupported gradient");


export const designTokenSetSchema = z
  .object({
    id: z.string().max(60).default("custom"),
    name: z.string().max(80).default("Custom"),
    mode: z.enum(["light", "dark"]).default("light"),
    colors: z
      .object({
        background: zHexOrTokenColor,
        foreground: zHexOrTokenColor,
        muted: zHexOrTokenColor,
        mutedForeground: zHexOrTokenColor,
        card: zHexOrTokenColor,
        cardForeground: zHexOrTokenColor,
        primary: zHexOrTokenColor,
        primaryForeground: zHexOrTokenColor,
        secondary: zHexOrTokenColor,
        secondaryForeground: zHexOrTokenColor,
        accent: zHexOrTokenColor,
        accentForeground: zHexOrTokenColor,
        border: zHexOrTokenColor,
        input: zHexOrTokenColor,
        ring: zHexOrTokenColor,
        success: zHexOrTokenColor,
        warning: zHexOrTokenColor,
        destructive: zHexOrTokenColor,
        overlay: zHexOrTokenColor,
      })
      .partial()
      .default({}),
    gradients: z
      .object({ hero: gradient.optional(), accent: gradient.optional(), mesh: gradient.optional() })
      .strict()
      .default({}),
    typography: z
      .object({
        fontSans: z.string().max(200).optional(),
        fontDisplay: z.string().max(200).optional(),
        fontMono: z.string().max(200).optional(),
        baseSize: z.string().max(20).optional(),
        scaleRatio: z.number().min(1.05).max(1.6).optional(),
        headingWeight: z.number().int().min(300).max(900).optional(),
        bodyWeight: z.number().int().min(300).max(900).optional(),
        lineHeight: z.number().min(1).max(2.2).optional(),
        letterSpacing: z.string().max(20).optional(),
      })
      .strict()
      .optional(),
    spacing: z
      .object({
        sectionY: z.string().max(20).optional(),
        containerMax: z.string().max(20).optional(),
        containerNarrow: z.string().max(20).optional(),
        gutter: z.string().max(20).optional(),
        radius: z.string().max(20).optional(),
        radiusLarge: z.string().max(20).optional(),
      })
      .strict()
      .optional(),
    effects: z
      .object({
        shadowSm: z.string().max(200).optional(),
        shadowMd: z.string().max(200).optional(),
        shadowLg: z.string().max(200).optional(),
        shadowGlow: z.string().max(200).optional(),
        blur: z.string().max(20).optional(),
        transitionFast: z.string().max(60).optional(),
        transitionBase: z.string().max(60).optional(),
      })
      .strict()
      .optional(),
    motion: z
      .object({
        enabled: z.boolean().optional(),
        defaultPreset: z.string().max(40).optional(),
        intensity: z.enum(["subtle", "balanced", "expressive"]).optional(),
      })
      .strict()
      .optional(),
    layout: z
      .object({
        headerStyle: z.enum(["solid", "transparent", "glass", "bordered"]).optional(),
        footerStyle: z.enum(["muted", "surface", "dark", "gradient"]).optional(),
        cardStyle: z.enum(["flat", "elevated", "bordered", "glass"]).optional(),
        cornerStyle: z.enum(["sharp", "soft", "round", "pill"]).optional(),
        density: z.enum(["compact", "comfortable", "spacious"]).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

