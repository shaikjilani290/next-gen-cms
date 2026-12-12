import { z } from "zod";
import { THEME_SLOTS } from "@yourcms/block-registry";
import { animationSchema, styleValuesSchema } from "@yourcms/validation";
import { designTokenSetSchema } from "./tokens-schema";

const slugSchema = z
  .string()
  .min(2)
  .max(64)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Theme ids must be kebab-case");

export const themePageDefinitionSchema = z
  .object({
    slug: z
      .string()
      .max(120)
      .regex(/^(\/|intentional:)[a-z0-9/_-]*$/i, "Page slugs start with / and use lowercase, dashes"),
    title: z.string().min(1).max(191),
    description: z.string().max(320).optional(),
    layout: z.string().max(80).default("standard"),
    status: z.enum(["published", "draft"]).default("published"),
    showInNavigation: z.boolean().default(false),
    navigationLabel: z.string().max(60).optional(),
    icon: z.string().max(60).optional(),
    /** Optional JSON content overriding the generated starter content. */
    content: z.unknown().optional(),
  })
  .strict();

export const themeLayoutDefinitionSchema = z
  .object({
    id: z.string().min(2).max(60).regex(/^[a-z0-9-]+$/),
    label: z.string().min(1).max(60),
    description: z.string().max(240).optional(),
    slots: z.array(z.enum(THEME_SLOTS)).min(1),
    /** Header and footer blocks used when a page does not override them. */
    headerBlocks: z.array(z.unknown()).default([]),
    footerBlocks: z.array(z.unknown()).default([]),
    sidebarBlocks: z.array(z.unknown()).default([]),
    grid: z
      .object({
        hasSidebar: z.boolean().default(false),
        contentWidth: z.enum(["full", "boxed", "narrow"]).default("boxed"),
      })
      .strict()
      .default({ hasSidebar: false, contentWidth: "boxed" }),
  })
  .strict();

export const themeStylesSchema = z
  .object({
    /** Extra variables applied on top of the token set. */
    variables: z.record(z.string().max(80)).optional(),
    /** Safe, allow-listed extra CSS (no @import, no url(http…)). */
    css: z.string().max(20000).optional(),
    /** Style presets the builder exposes as one-click block overrides. */
    blockPresets: z.record(styleValuesSchema).optional(),
    animations: z.record(animationSchema).optional(),
  })
  .strict()
  .default({});

export const themeManifestSchema = z
  .object({
    id: slugSchema,
    name: z.string().min(1).max(120),
    version: z.string().regex(/^\d+\.\d+\.\d+$/, "Theme versions are semver"),
    description: z.string().max(400),
    author: z.string().max(120).optional(),
    license: z.string().max(60).default("MIT"),
    category: z.enum(["business", "agency", "portfolio", "blog", "saas", "restaurant", "personal", "ecommerce"]),
    previewImage: z.string().max(2048).optional(),
    tags: z.array(z.string().max(30)).max(12).default([]),
    supportsDarkMode: z.boolean().default(true),
    minimumPlanSlug: z.string().max(60).default("free"),
    capabilities: z
      .object({
        blog: z.boolean().default(false),
        forms: z.boolean().default(false),
        gallery: z.boolean().default(false),
        ecommerce: z.boolean().default(false),
      })
      .strict()
      .default({ blog: false, forms: false, gallery: false, ecommerce: false }),
    tokens: designTokenSetSchema,
    darkTokens: designTokenSetSchema.optional(),
    styles: themeStylesSchema,
    layouts: z.array(themeLayoutDefinitionSchema).min(1),
    pages: z.array(themePageDefinitionSchema).min(1),
    /** Blocks the theme requires (validated against the registry at install). */
    requiredBlocks: z.array(z.string().max(60)).default([]),
    /** Seed collections the theme creates (blog posts, projects…). */
    collections: z
      .array(
        z
          .object({
            slug: z.string().regex(/^[a-z0-9-]+$/).max(60),
            name: z.string().max(80),
            description: z.string().max(320).optional(),
            /** Serve /c/<slug> dynamic routes for published entries (default true). */
            hasRoutes: z.boolean().default(true),
            fields: z
              .array(
                z
                  .object({
                    key: z.string().regex(/^[a-z][a-z0-9_]*$/).max(40),
                    label: z.string().max(80),
                    type: z.enum(["text", "rich-text", "number", "boolean", "date", "media", "select", "json"]),
                    required: z.boolean().default(false),
                    options: z.array(z.string().max(60)).max(40).optional(),
                  })
                  .strict(),
              )
              .max(30),
            sampleEntries: z.array(z.record(z.unknown())).max(24).default([]),
          })
          .strict(),
      )
      .default([]),
  })
  .strict();

export type ThemeManifestInput = z.infer<typeof themeManifestSchema>;
export type ThemePageDefinitionInput = z.infer<typeof themePageDefinitionSchema>;
export type ThemeLayoutDefinitionInput = z.infer<typeof themeLayoutDefinitionSchema>;

