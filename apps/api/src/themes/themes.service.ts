import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { randomUUID } from "node:crypto";
import { Repository } from "typeorm";
import { blockRegistry } from "@yourcms/block-registry";
import { baseTokens, mergeTokens, type DesignTokenSet } from "@yourcms/design-tokens";
import { planThemeInstall, type InstallPlan } from "@yourcms/theme-engine";
import { CONTENT_SCHEMA_VERSION, type ContentBlock, type PageContent } from "@yourcms/shared-types";
import { GlobalStyles, Page, PageSeo, Site, SiteTheme, Theme, ThemeTemplate, ThemeVersion } from "../entities";
import { mergeStyleTokens, SiteDocumentsService } from "../documents/documents.service";
import { CollectionsService } from "../collections/collections.service";
import { AuditService } from "../platform/audit.service";
import { ThemeCatalog } from "./theme-catalog";

export interface ThemeSummary {
  slug: string;
  name: string;
  description: string;
  category: string;
  version: string;
  tags: string[];
  supportsDarkMode: boolean;
  minimumPlanSlug: string;
  previewImage: string | null;
  pageCount: number;
  layoutCount: number;
  capabilities: Record<string, boolean>;
}

/**
 * Theme installation and activation.
 *
 * A theme is a content generator: installing it creates the pages it declares
 * that the site is missing. Existing pages are never rewritten, so switching
 * themes cannot destroy content an editor has written.
 */
@Injectable()
export class ThemesService {
  constructor(
    @InjectRepository(Theme) private readonly themes: Repository<Theme>,
    @InjectRepository(ThemeVersion) private readonly versions: Repository<ThemeVersion>,
    @InjectRepository(ThemeTemplate) private readonly templates: Repository<ThemeTemplate>,
    @InjectRepository(SiteTheme) private readonly siteThemes: Repository<SiteTheme>,
    @InjectRepository(GlobalStyles) private readonly globalStyles: Repository<GlobalStyles>,
    @InjectRepository(Page) private readonly pages: Repository<Page>,
    @InjectRepository(PageSeo) private readonly seo: Repository<PageSeo>,
    private readonly catalog: ThemeCatalog,
    private readonly audit: AuditService,
    private readonly documents: SiteDocumentsService,
    private readonly collections: CollectionsService,
  ) {}

  gallery(): ThemeSummary[] {
    return this.catalog.all().map((loaded) => {
      const theme = loaded.manifest;
      return {
        slug: theme.id,
        name: theme.name,
        description: theme.description,
        category: theme.category,
        version: theme.version,
        tags: theme.tags,
        supportsDarkMode: theme.supportsDarkMode,
        minimumPlanSlug: theme.minimumPlanSlug,
        previewImage: theme.previewImage ?? null,
        pageCount: theme.pages.length,
        layoutCount: theme.layouts.length,
        capabilities: { ...theme.capabilities },
      };
    });
  }

  detail(slug: string) {
    const loaded = this.catalog.find(slug);
    if (!loaded) {
      throw new NotFoundException({ code: "THEME_NOT_FOUND", message: "Theme " + slug + " is not available on this server" });
    }
    const manifest = loaded.manifest;
    return {
      slug: manifest.id,
      name: manifest.name,
      version: manifest.version,
      description: manifest.description,
      category: manifest.category,
      tags: manifest.tags,
      supportsDarkMode: manifest.supportsDarkMode,
      minimumPlanSlug: manifest.minimumPlanSlug,
      capabilities: manifest.capabilities,
      tokens: manifest.tokens,
      darkTokens: manifest.darkTokens ?? null,
      pages: manifest.pages.map((page) => ({
        slug: page.slug,
        title: page.title,
        layout: page.layout,
        status: page.status,
        description: page.description ?? null,
      })),
      layouts: manifest.layouts.map((layout) => ({
        id: layout.id,
        label: layout.label,
        slots: layout.slots,
        headerBlocks: layout.headerBlocks,
        footerBlocks: layout.footerBlocks,
        sidebarBlocks: layout.sidebarBlocks,
      })),
      collections: manifest.collections,
      preview: this.buildPreview(slug),
    };
  }

  /** The exact page trees the theme would create, for a live gallery preview. */
  buildPreview(slug: string) {
    const plan = this.plan(slug, { planSlugs: ["free"], existingPageSlugs: [] });
    return {
      themeId: plan.themeId,
      version: plan.themeVersion,
      tokens: plan.tokens,
      darkTokens: plan.darkTokens,
      pages: plan.pages.map((page) => ({
        slug: page.slug,
        title: page.title,
        layout: page.layout,
        blocks: page.blocks,
      })),
      warnings: plan.warnings,
    };
  }

  plan(slug: string, options: { existingPageSlugs?: string[]; planSlugs?: string[] }): InstallPlan {
    const loaded = this.catalog.find(slug);
    if (!loaded) {
      throw new NotFoundException({ code: "THEME_NOT_FOUND", message: "Theme " + slug + " is not available on this server" });
    }
    try {
      return planThemeInstall(loaded.manifest, {
        registry: blockRegistry,
        existingPageSlugs: options.existingPageSlugs ?? [],
        planSlugs: options.planSlugs ?? ["free"],
      });
    } catch (error) {
      throw new BadRequestException({ code: "THEME_INVALID", message: (error as Error).message });
    }
  }

  async current(siteId: string) {
    const binding = await this.siteThemes.findOne({ where: { siteId } });
    const styles = await this.globalStyles.findOne({ where: { siteId } });
    const theme = binding && binding.themeId ? await this.themes.findOne({ where: { id: binding.themeId } }) : null;
    // The legacy headerOverride/footerOverride fields keep working for existing
    // consumers, but they now mirror the versioned document DRAFTS; the public
    // site reads the PUBLISHED documents instead (ADR-018).
    const headerDoc = await this.documents.get(siteId, "header");
    const footerDoc = await this.documents.get(siteId, "footer");
    const enrichedBinding = binding
      ? {
          ...binding,
          headerOverride: headerDoc?.draft ?? binding.headerOverride,
          footerOverride: footerDoc?.draft ?? binding.footerOverride,
          headerPublished: headerDoc?.published ?? null,
          footerPublished: footerDoc?.published ?? null,
          headerDraftVersion: headerDoc?.draftVersion ?? 0,
          footerDraftVersion: footerDoc?.draftVersion ?? 0,
          hasUnpublishedChanges: {
            header: headerDoc ? this.documents.hasUnpublishedChanges(headerDoc) : false,
            footer: footerDoc ? this.documents.hasUnpublishedChanges(footerDoc) : false,
          },
        }
      : null;
    return { binding: enrichedBinding, styles, theme };
  }

  async install(site: Site, slug: string, actorUserId: string, options: { activate: boolean; planSlugs: string[] }) {
    const existingPages = await this.pages.find({ where: { siteId: site.id }, select: ["id", "slug", "title"] });
    const existingSlugs = existingPages.map((page) => page.slug);
    const plan = this.plan(slug, { existingPageSlugs: existingSlugs, planSlugs: options.planSlugs });
    const themeRow = await this.upsertTheme(plan.themeId, actorUserId);
    await this.saveVersion(themeRow, plan, actorUserId);
    await this.saveTemplates(themeRow, plan);

    // Seed the theme's collections (blog posts, news, faculty…) BEFORE page
    // creation, then rewrite slug references in the planned content to the
    // created collection ids. Theme content binds collection-list blocks by
    // the seed SLUG (ids are unknowable at authoring time). Pages are cloned
    // first: inline manifest content is returned by reference and the catalog
    // caches manifests — in-place rewrites would poison later installs.
    const seedResult =
      plan.collections.length > 0
        ? await this.collections.seedThemeCollections(site, plan.collections, actorUserId)
        : { ids: new Map<string, string>(), warnings: [] as string[], seeded: [] as string[] };
    if (seedResult.ids.size > 0) {
      for (const planned of plan.pages) {
        planned.blocks = structuredClone(planned.blocks);
        this.rewriteCollectionRefs(planned.blocks, seedResult.ids);
      }
      for (const layout of plan.layouts) {
        layout.headerBlocks = structuredClone(layout.headerBlocks);
        layout.footerBlocks = structuredClone(layout.footerBlocks);
        layout.sidebarBlocks = structuredClone(layout.sidebarBlocks);
        this.rewriteCollectionRefs(layout.headerBlocks, seedResult.ids);
        this.rewriteCollectionRefs(layout.footerBlocks, seedResult.ids);
        this.rewriteCollectionRefs(layout.sidebarBlocks, seedResult.ids);
      }
    }

    const created: string[] = [];
    let order = await this.pages.count({ where: { siteId: site.id } });
    for (const planned of plan.pages) {
      if (!planned.isNew) continue;
      const pageId = randomUUID();
      const content: PageContent = {
        schemaVersion: CONTENT_SCHEMA_VERSION,
        pageId,
        settings: { title: planned.title, layout: planned.layout },
        blocks: planned.blocks as unknown as ContentBlock[],
      };
      const homepageTaken = await this.pages.count({ where: { siteId: site.id, isHomepage: true } });
      await this.pages.save(
        this.pages.create({
          id: pageId,
          siteId: site.id,
          slug: planned.slug,
          title: planned.title,
          status: planned.status,
          isHomepage: planned.slug === "/" || (order === 0 && homepageTaken === 0),
          isDynamic: false,
          collectionId: null,
          content: content as unknown as Record<string, unknown>,
          layoutId: planned.layout,
          sourceThemeId: themeRow.id,
          sortOrder: order,
          lastEditedByUserId: actorUserId,
          createdByUserId: actorUserId,
        }),
      );
      if (planned.description) {
        await this.seo.save(
          this.seo.create({
            id: randomUUID(),
            pageId,
            title: planned.title,
            description: planned.description,
            siteId: site.id,
            robots: "index,follow",
            twitterCard: "summary_large_image",
          }),
        );
      }
      created.push(planned.slug);
      order += 1;
    }

    await this.writeStyles(site.id, plan.tokens, plan.darkTokens);
    const binding = await this.bindSite(site.id, themeRow, plan, actorUserId, options.activate);
    await this.audit.record({
      action: options.activate ? "theme.activated" : "theme.installed",
      actorUserId,
      siteId: site.id,
      organizationId: site.organizationId,
      resourceType: "theme",
      resourceId: themeRow.id,
      metadata: { slug: plan.themeId, version: plan.themeVersion, createdPages: created.length },
    });
    return {
      theme: plan.themeId,
      version: plan.themeVersion,
      createdPages: created,
      skippedPages: existingSlugs,
      layouts: plan.layouts.map((layout) => layout.id),
      seededCollections: seedResult.seeded,
      warnings: [...plan.warnings, ...seedResult.warnings],
      activated: binding.activatedAt !== null,
    };
  }

  /** Replace collection-list `collectionId` slug references with seeded UUIDs (in place). */
  private rewriteCollectionRefs(blocks: unknown[], ids: Map<string, string>): void {
    for (const block of blocks) {
      if (!block || typeof block !== "object") continue;
      const record = block as { type?: string; props?: Record<string, unknown>; children?: unknown[] };
      if (
        record.type === "collection-list" &&
        record.props &&
        typeof record.props.collectionId === "string" &&
        ids.has(record.props.collectionId)
      ) {
        record.props.collectionId = ids.get(record.props.collectionId) as string;
      }
      if (Array.isArray(record.children)) this.rewriteCollectionRefs(record.children, ids);
    }
  }

  async resetSlots(site: Site, actorUserId: string, slot?: "header" | "footer") {
    const { binding, theme } = await this.current(site.id);
    if (!binding || !theme) {
      throw new NotFoundException({ code: "THEME_NOT_BOUND", message: "This website has no active theme" });
    }
    const plan = this.plan(theme.slug, { planSlugs: ["free"] });
    const firstLayout = plan.layouts[0];
    // Reset writes the DRAFT only: the published header/footer keep serving
    // until the owner explicitly publishes the reset.
    if (!slot || slot === "header") {
      await this.documents.saveDraft(
        site.id,
        "header",
        firstLayout ? ({ blocks: firstLayout.headerBlocks } as Record<string, unknown>) : { blocks: [] },
        actorUserId,
        { label: "theme reset", organizationId: site.organizationId },
      );
    }
    if (!slot || slot === "footer") {
      await this.documents.saveDraft(
        site.id,
        "footer",
        firstLayout ? ({ blocks: firstLayout.footerBlocks } as Record<string, unknown>) : { blocks: [] },
        actorUserId,
        { label: "theme reset", organizationId: site.organizationId },
      );
    }
    await this.audit.record({
      action: "theme.slots_reset",
      actorUserId,
      siteId: site.id,
      organizationId: site.organizationId,
      resourceType: "site_theme",
      resourceId: binding.id,
      metadata: { slot: slot ?? "both" },
    });
    return this.documents.summary(site.id, slot === "footer" ? "footer" : "header");
  }

  async updateSlots(
    site: Site,
    patch: { header?: ContentBlock[]; footer?: ContentBlock[] },
    actorUserId: string,
    versions: { header?: number; footer?: number } = {},
  ) {
    const { binding } = await this.current(site.id);
    if (!binding) throw new NotFoundException({ code: "THEME_NOT_BOUND", message: "This website has no active theme" });
    if (patch.header) {
      await this.documents.saveDraft(site.id, "header", { blocks: patch.header } as Record<string, unknown>, actorUserId, {
        expectedVersion: versions.header,
        label: "slots update",
        organizationId: site.organizationId,
      });
    }
    if (patch.footer) {
      await this.documents.saveDraft(site.id, "footer", { blocks: patch.footer } as Record<string, unknown>, actorUserId, {
        expectedVersion: versions.footer,
        label: "slots update",
        organizationId: site.organizationId,
      });
    }
    return {
      header: await this.documents.summary(site.id, "header"),
      footer: await this.documents.summary(site.id, "footer"),
    };
  }

  async publishSlots(site: Site, actorUserId: string, slot?: "header" | "footer") {
    const kinds: ("header" | "footer")[] = slot ? [slot] : ["header", "footer"];
    for (const kind of kinds) {
      await this.documents.publish(site.id, kind, actorUserId, { organizationId: site.organizationId });
    }
    return {
      header: await this.documents.summary(site.id, "header"),
      footer: await this.documents.summary(site.id, "footer"),
    };
  }

  async readStyles(siteId: string) {
    const styles = await this.globalStyles.findOne({ where: { siteId } });
    const doc = await this.documents.get(siteId, "styles");
    const draftTokens = doc?.draft ?? styles?.tokens ?? { light: baseTokens, dark: baseTokens };
    return {
      tokens: draftTokens,
      publishedTokens: doc?.published ?? null,
      draftVersion: doc?.draftVersion ?? 0,
      publishedVersion: doc?.publishedVersion ?? 0,
      hasUnpublishedChanges: doc ? this.documents.hasUnpublishedChanges(doc) : false,
      globalCss: styles?.globalCss ?? null,
      typography: styles?.typography ?? null,
    };
  }

  async updateStyles(siteId: string, tokens: Partial<DesignTokenSet>, actorUserId: string, organizationId: string | null = null, expectedVersion?: number) {
    const doc = await this.documents.get(siteId, "styles");
    const currentDraft = (doc?.draft as { light?: DesignTokenSet } | null)?.light ?? null;
    const merged = mergeStyleTokens({ light: currentDraft }, tokens);
    const payload = merged as unknown as Record<string, unknown>;
    await this.documents.saveDraft(siteId, "styles", payload, actorUserId, {
      expectedVersion,
      label: "tokens update",
      organizationId,
    });
    // Keep the legacy row in sync as the draft mirror for defensive readers.
    const row = await this.globalStyles.findOne({ where: { siteId } });
    if (row) {
      row.tokens = payload;
      await this.globalStyles.save(row);
    } else {
      await this.globalStyles.save(
        this.globalStyles.create({ id: randomUUID(), siteId, tokens: payload, globalCss: null, typography: null }),
      );
    }
    return this.readStyles(siteId);
  }

  async publishStyles(site: Site, actorUserId: string) {
    await this.documents.publish(site.id, "styles", actorUserId, { organizationId: site.organizationId });
    return this.readStyles(site.id);
  }

  private async upsertTheme(slug: string, _actorUserId: string): Promise<Theme> {
    const loaded = this.catalog.find(slug);
    if (!loaded) throw new NotFoundException({ code: "THEME_NOT_FOUND", message: "Theme not found" });
    const manifest = loaded.manifest;
    const versionNumber = Number(manifest.version.split(".")[0]) || 1;
    const existing = await this.themes.findOne({ where: { slug } });
    if (existing) {
      existing.name = manifest.name;
      existing.description = manifest.description;
      existing.category = manifest.category;
      existing.bundled = true;
      existing.latestVersion = versionNumber;
      return this.themes.save(existing);
    }
    return this.themes.save(
      this.themes.create({
        id: randomUUID(),
        slug,
        name: manifest.name,
        description: manifest.description,
        category: manifest.category,
        plan: manifest.minimumPlanSlug === "free" ? "free" : "professional",
        bundled: true,
        isApproved: true,
        isPublic: true,
        createdByOrganizationId: null,
        previewImageUrl: manifest.previewImage ?? null,
        latestVersion: versionNumber,
      }),
    );
  }

  private async saveVersion(theme: Theme, plan: InstallPlan, actorUserId: string): Promise<void> {
    const loaded = this.catalog.find(plan.themeId);
    const versionNumber = Number(plan.themeVersion.split(".")[0]) || theme.latestVersion;
    const existing = await this.versions.findOne({ where: { themeId: theme.id, version: versionNumber } });
    if (existing) return;
    await this.versions.save(
      this.versions.create({
        id: randomUUID(),
        themeId: theme.id,
        version: versionNumber,
        semver: plan.themeVersion,
        package: (loaded ? loaded.manifest : {}) as unknown as Record<string, unknown>,
        tokens: plan.tokens as unknown as Record<string, unknown>,
        createdByUserId: actorUserId,
        source: "bundled",
      }),
    );
  }

  private async saveTemplates(theme: Theme, plan: InstallPlan): Promise<void> {
    const existing = await this.templates.count({ where: { themeId: theme.id } });
    if (existing > 0) return;
    await this.templates.save(
      plan.layouts.map((layout) =>
        this.templates.create({
          id: randomUUID(),
          themeId: theme.id,
          slug: layout.id + "-header",
          name: layout.label + " header",
          category: "header",
          blocks: layout.headerBlocks,
          createdAt: new Date(),
        }),
      ),
    );
  }

  private async writeStyles(siteId: string, tokens: DesignTokenSet, darkTokens: DesignTokenSet) {
    const row = await this.globalStyles.findOne({ where: { siteId } });
    const payload = { light: tokens, dark: darkTokens } as unknown as Record<string, unknown>;
    if (!row) {
      await this.globalStyles.save(
        this.globalStyles.create({ id: randomUUID(), siteId, tokens: payload, globalCss: null, typography: null }),
      );
    } else {
      row.tokens = payload;
      await this.globalStyles.save(row);
    }
    // Keep the versioned styles document in step with theme activation: a fresh
    // install publishes the theme tokens, and a re-install/activate re-applies
    // them (parity with the legacy overwrite behaviour).
    await this.documents.applyThemeDefaults(siteId, "styles", payload);
  }

  private async bindSite(
    siteId: string,
    theme: Theme,
    plan: InstallPlan,
    actorUserId: string,
    activate: boolean,
  ): Promise<SiteTheme> {
    const binding = (await this.siteThemes.findOne({ where: { siteId } })) ?? this.siteThemes.create({ id: randomUUID(), siteId });
    const firstLayout = plan.layouts[0];
    binding.themeId = theme.id;
    binding.themeVersion = theme.latestVersion;
    binding.layouts = Object.fromEntries(plan.layouts.map((layout) => [layout.id, { label: layout.label }]));
    if (!binding.headerOverride) binding.headerOverride = firstLayout ? { blocks: firstLayout.headerBlocks } : null;
    if (!binding.footerOverride) binding.footerOverride = firstLayout ? { blocks: firstLayout.footerBlocks } : null;
    if (!binding.headerRef) binding.headerRef = firstLayout ? firstLayout.id : null;
    if (!binding.footerRef) binding.footerRef = firstLayout ? firstLayout.id : null;
    // Ensure the versioned documents exist. On first bind the theme defaults
    // become both draft and published (a fresh install is publicly coherent);
    // ensure() never touches documents the user has already edited.
    await this.documents.ensure(siteId, "header", firstLayout ? { draft: { blocks: firstLayout.headerBlocks }, published: { blocks: firstLayout.headerBlocks } } : undefined);
    await this.documents.ensure(siteId, "footer", firstLayout ? { draft: { blocks: firstLayout.footerBlocks }, published: { blocks: firstLayout.footerBlocks } } : undefined);
    if (activate) {
      binding.activatedAt = new Date();
      binding.activatedByUserId = actorUserId;
    }
    return this.siteThemes.save(binding);
  }
}
