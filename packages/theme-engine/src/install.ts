import { BlockRegistry } from "@yourcms/block-registry";
import { baseTokens, mergeTokens, withDarkPalette, type DesignTokenSet } from "@yourcms/design-tokens";
import { themeManifestSchema, type ThemeManifestInput } from "./manifest";
import { parseThemeManifest } from "./loader";
import { generatePageContent, generateSlotBlocks, type GeneratedBlock } from "./starter-content";

export interface InstallOptions {
  registry: BlockRegistry;
  /** Slugs that already exist for the site; their content is never overwritten. */
  existingPageSlugs?: string[];
  planSlugs?: string[];
}

export interface PlannedPage {
  slug: string;
  title: string;
  description: string | null;
  layout: string;
  status: "published" | "draft";
  showInNavigation: boolean;
  navigationLabel: string | null;
  icon: string | null;
  isNew: boolean;
  blocks: GeneratedBlock[];
}

export interface InstallPlan {
  themeId: string;
  themeVersion: string;
  tokens: DesignTokenSet;
  darkTokens: DesignTokenSet;
  layouts: { id: string; label: string; headerBlocks: GeneratedBlock[]; footerBlocks: GeneratedBlock[]; sidebarBlocks: GeneratedBlock[] }[];
  pages: PlannedPage[];
  collections: ThemeManifestInput["collections"];
  warnings: string[];
}

/**
 * Build the deterministic install plan for a theme: resolved tokens, slot trees,
 * derived pages and collection seeds. Used both by the real installer and by the
 * builder theme preview so what you see is what gets written.
 */
export function planThemeInstall(rawManifest: unknown, options: InstallOptions): InstallPlan {
  const validated = parseThemeManifest(rawManifest);
  if (!validated.ok || !validated.manifest) {
    throw new Error(`Invalid theme manifest: ${validated.errors.join("; ")}`);
  }
  const theme = validated.manifest;
  const warnings: string[] = [];
  const existing = new Set(options.existingPageSlugs ?? []);
  const planSlugs = new Set(options.planSlugs ?? ["free"]);

  for (const required of theme.requiredBlocks) {
    if (!options.registry.has(required)) {
      throw new Error(`Theme "${theme.id}" requires block "${required}" which is not registered (missing plugin?)`);
    }
  }
  const tokens = mergeTokens(baseTokens, theme.tokens as Partial<DesignTokenSet>);
  const darkTokens = theme.darkTokens
    ? mergeTokens(withDarkPalette(baseTokens), theme.darkTokens as Partial<DesignTokenSet>)
    : withDarkPalette(tokens);

  if (!planSlugs.has(theme.minimumPlanSlug)) {
    warnings.push(`Theme requires the "${theme.minimumPlanSlug}" plan or higher.`);
  }

  const layouts = theme.layouts.map((layout) => ({
    id: layout.id,
    label: layout.label,
    headerBlocks: generateSlotBlocks(options.registry, layout.headerBlocks),
    footerBlocks: generateSlotBlocks(options.registry, layout.footerBlocks),
    sidebarBlocks: generateSlotBlocks(options.registry, layout.sidebarBlocks),
  }));

  const pages: PlannedPage[] = theme.pages.map((page) => {
    const isNew = !existing.has(page.slug);
    return {
      slug: page.slug,
      title: page.title,
      description: page.description ?? null,
      layout: page.layout,
      status: page.status,
      showInNavigation: page.showInNavigation,
      navigationLabel: page.navigationLabel ?? page.title,
      icon: page.icon ?? null,
      isNew,
      blocks: generatePageContent(options.registry, theme, page).blocks,
    };
  });

  const seen = new Set<string>();
  for (const page of pages) {
    if (seen.has(page.slug)) throw new Error(`Theme declares the page slug "${page.slug}" twice`);
    seen.add(page.slug);
  }
  const layoutIds = new Set(layouts.map((layout) => layout.id));
  for (const page of pages) {
    if (!layoutIds.has(page.layout)) {
      warnings.push(`Page "${page.slug}" uses unknown layout "${page.layout}" - falling back to "${layouts[0]?.id}".`);
      page.layout = layouts[0]?.id ?? "standard";
    }
  }

  return {
    themeId: theme.id,
    themeVersion: theme.version,
    tokens,
    darkTokens,
    layouts,
    pages,
    collections: theme.collections,
    warnings,
  };
}

export { themeManifestSchema };

