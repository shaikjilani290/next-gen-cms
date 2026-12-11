import { Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { createHash } from "node:crypto";
import { IsNull, Repository } from "typeorm";
import { getBranding, serverEnv } from "@yourcms/config";
import { blockRegistry } from "@yourcms/block-registry";
import { tokensToCss } from "@yourcms/design-tokens";
import { renderDocument, renderPageBody, type MediaResolver } from "@yourcms/renderer";
import { buildAnimationTags, collectAnimationConfigs } from "@yourcms/animation-engine";
import { planThemeInstall } from "@yourcms/theme-engine";
import type { ContentBlock, PageContent, SeoSettings } from "@yourcms/shared-types";
import { GlobalStyles, MediaFile, Page, PagePublication, PageRedirect, PageSeo, PreviewToken, Site, SiteDomain, SiteTheme, Theme } from "../entities";
import { ComponentsService } from "../components/components.service";
import { SiteDocumentsService } from "../documents/documents.service";
import { FormsService, type PublicFormEntry } from "../forms/forms.service";
import { StorageService } from "../storage/storage.service";
import { ThemeCatalog } from "../themes/theme-catalog";

export interface RenderedPage {
  status: number;
  contentType: string;
  body: string;
  etag?: string;
  location?: string;
}

/** sha256 of a preview token, matching PreviewToken storage. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Collects form block formIds from a block tree (depth-first, deduped). */
function collectFormIds(blocks: ContentBlock[] | undefined | null): string[] {
  const ids: string[] = [];
  const walk = (list: ContentBlock[] | undefined | null): void => {
    for (const block of list ?? []) {
      if (!block || typeof block !== "object") continue;
      if (block.type === "form") {
        const formId = (block.props as { formId?: unknown } | undefined)?.formId;
        if (typeof formId === "string" && formId.trim()) ids.push(formId.trim());
      }
      walk(block.children);
    }
  };
  walk(blocks);
  return [...new Set(ids)];
}

@Injectable()
export class PublicRenderService {
  constructor(
    @InjectRepository(Site) private readonly sites: Repository<Site>,
    @InjectRepository(Page) private readonly pages: Repository<Page>,
    @InjectRepository(PageSeo) private readonly seo: Repository<PageSeo>,
    @InjectRepository(PageRedirect) private readonly redirects: Repository<PageRedirect>,
    @InjectRepository(MediaFile) private readonly media: Repository<MediaFile>,
    @InjectRepository(PagePublication) private readonly publications: Repository<PagePublication>,
    @InjectRepository(SiteTheme) private readonly siteThemes: Repository<SiteTheme>,
    @InjectRepository(GlobalStyles) private readonly styles: Repository<GlobalStyles>,
    @InjectRepository(Theme) private readonly themes: Repository<Theme>,
    @InjectRepository(PreviewToken) private readonly previews: Repository<PreviewToken>,
    @InjectRepository(SiteDomain) private readonly domains: Repository<SiteDomain>,
    private readonly catalog: ThemeCatalog,
    private readonly storage: StorageService,
    private readonly documents: SiteDocumentsService,
    private readonly components: ComponentsService,
    private readonly forms: FormsService,
  ) {}

  private async buildMediaMap(siteId: string, blocks: ContentBlock[]): Promise<Map<string, { url: string; alt: string | null; width: number | null; height: number | null }>> {
    const ids = new Set<string>();
    const walk = (list: ContentBlock[] | undefined) => {
      for (const block of list ?? []) {
        const collect = (value: unknown) => {
          if (typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value)) ids.add(value);
        };
        for (const [key, value] of Object.entries(block.props ?? {})) {
          if (/media/i.test(key)) collect(value);
          if (Array.isArray(value)) for (const item of value) if (item && typeof item === "object") for (const [k, v] of Object.entries(item as Record<string, unknown>)) if (/media/i.test(k)) collect(v);
        }
        walk(block.children);
      }
    };
    walk(blocks);
    const map = new Map<string, { url: string; alt: string | null; width: number | null; height: number | null }>();
    if (ids.size === 0) return map;
    const rows = await this.media.find({ where: { siteId } });
    for (const row of rows) {
      if (!ids.has(row.id)) continue;
      // Media URLs are derived from the storage driver, never stored, so a host change stays consistent.
      map.set(row.id, { url: this.storage.current.url(row.storageKey), alt: row.altText, width: row.width, height: row.height });
    }
    return map;
  }

  private async headerFooter(site: Site, themeRow: Theme | null): Promise<{ header: ContentBlock[]; footer: ContentBlock[] }> {
    // Published documents are the source of truth for public rendering (ADR-018):
    // unpublished header/footer drafts never reach the public site.
    const publishedHeader = await this.documents.publishedBlocks(site.id, "header");
    const publishedFooter = await this.documents.publishedBlocks(site.id, "footer");
    const binding = await this.siteThemes.findOne({ where: { siteId: site.id } });
    const legacyHeader = (binding?.headerOverride as { blocks?: ContentBlock[] } | null)?.blocks ?? null;
    const legacyFooter = (binding?.footerOverride as { blocks?: ContentBlock[] } | null)?.blocks ?? null;
    let header = publishedHeader ?? legacyHeader;
    let footer = publishedFooter ?? legacyFooter;
    if (header !== null && footer !== null) return { header, footer };
    if (!themeRow) return { header: header ?? [], footer: footer ?? [] };
    const loaded = this.catalog.find(themeRow.slug);
    if (!loaded) return { header: header ?? [], footer: footer ?? [] };
    const plan = planThemeInstall(loaded.manifest, { registry: blockRegistry, existingPageSlugs: [], planSlugs: ["free"] });
    const layout = plan.layouts[0];
    return {
      header: header ?? layout?.headerBlocks ?? [],
      footer: footer ?? layout?.footerBlocks ?? [],
    };
  }

  private async tokensCss(siteId: string): Promise<string> {
    // Published tokens are the source of truth for public rendering (ADR-018).
    const published = await this.documents.publishedTokens(siteId);
    if (published) {
      try {
        return tokensToCss(published);
      } catch {
        // fall through to the legacy row
      }
    }
    const row = await this.styles.findOne({ where: { siteId } });
    const tokens = (row?.tokens as { light?: never } | null)?.light;
    if (!tokens) return "";
    try {
      return tokensToCss(tokens);
    } catch {
      return "";
    }
  }

  /** Render a published page, or the homepage when the path is "/". */
  async renderPage(site: Site, path: string, host: string): Promise<RenderedPage> {
    const slug = path === "/" || path === "" ? "/" : path.replace(/\/+$/, "");
    const page =
      (await this.pages.findOne({ where: { siteId: site.id, slug, deletedAt: IsNull() } })) ??
      (slug === "/" ? await this.pages.findOne({ where: { siteId: site.id, isHomepage: true, deletedAt: IsNull() } }) : null);

    if (!page) {
      const redirect = await this.redirects.findOne({ where: { siteId: site.id, fromPath: slug } });
      if (redirect) return { status: redirect.statusCode, contentType: "text/plain; charset=utf-8", body: "", location: redirect.toPath };
      throw new NotFoundException({ code: "PAGE_NOT_FOUND", message: "Page not found" });
    }
    if (page.status !== "published") {
      throw new NotFoundException({ code: "PAGE_NOT_FOUND", message: "Page not found" });
    }

    // Published output always comes from the immutable publication snapshot,
    // never from the working draft: editing (or autosaving) a published page
    // must not change what public visitors see until the next publish.
    const publication = await this.publications.findOne({ where: { pageId: page.id, isActive: true } });
    if (!publication) {
      throw new NotFoundException({ code: "PAGE_NOT_FOUND", message: "Page not found" });
    }

    const content = publication.content as unknown as PageContent;
    const snapshot = publication.seo as Record<string, unknown> | null;
    const seo: SeoSettings = {
      title: (snapshot?.title as string) ?? page.title,
      description: (snapshot?.description as string) ?? undefined,
      canonical: (snapshot?.canonical as string) ?? undefined,
      robots: (snapshot?.robots as SeoSettings["robots"]) ?? "index,follow",
      ogTitle: (snapshot?.openGraph as { title?: string } | null)?.title,
      ogImage: (snapshot?.ogImageUrl as string) ?? undefined,
      twitterCard: (snapshot?.twitterCard as SeoSettings["twitterCard"]) ?? "summary_large_image",
    };
    const themeRow = await this.activeTheme(site);
    const slots = await this.headerFooter(site, themeRow);
    // Linked component instances resolve to PUBLISHED component content before
    // rendering (ADR-020): unresolved/archived refs are dropped — draft data
    // never reaches public output.
    const hydratedBody = await this.components.hydrate(site.id, content.blocks, "published");
    const hydratedHeader = await this.components.hydrate(site.id, slots.header, "published");
    const hydratedFooter = await this.components.hydrate(site.id, slots.footer, "published");
    const hydratedContent: PageContent = { ...content, blocks: hydratedBody.blocks };
    const allBlocks = [...hydratedBody.blocks, ...hydratedHeader.blocks, ...hydratedFooter.blocks];
    const mediaMap = await this.buildMediaMap(site.id, allBlocks);
    // Form blocks resolve PUBLISHED form definitions only (site-scoped): draft
    // form content never reaches public output (ADR-021).
    const formsMap = await this.forms.renderMap(site.id);
    const resolvedOrigin = await this.originFor(site, host);

    const rendered = renderDocument({
      page: hydratedContent,
      seo,
      site: {
        siteName: site.name,
        origin: resolvedOrigin,
        path: page.slug === "/" ? "/" : page.slug,
        resolveMedia: (id) => mediaMap.get(id) ?? null,
        headerBlocks: hydratedHeader.blocks,
        footerBlocks: hydratedFooter.blocks,
        forms: formsMap,
      },
      tokensCss: await this.tokensCss(site.id),
    });
    let body = this.applyAnimationRuntime(rendered, hydratedBody.blocks, hydratedHeader.blocks, hydratedFooter.blocks);
    body = this.applyFormRuntime(body, allBlocks, formsMap);
    // Stable ETag derived from the published snapshot + published document,
    // component and form versions, so conditional requests (304) work and any
    // publish invalidates caches immediately. Draft autosaves do NOT change it.
    const docVersions = await this.documents.publishedVersions(site.id);
    const componentVersions = [
      ...hydratedBody.componentVersions,
      ...hydratedHeader.componentVersions,
      ...hydratedFooter.componentVersions,
    ];
    const maxComponentVersion = componentVersions.length > 0 ? Math.max(...componentVersions) : 0;
    // Form state covers publish (version), archive/unarchive (disabled + key
    // presence) — any change to a referenced form invalidates page caches.
    const formState = collectFormIds(allBlocks)
      .map((formId) => {
        const entry = formsMap[formId];
        return entry ? `${formId}:${entry.publishedVersion}:${entry.disabled ? "d" : "l"}:${entry.publicKey ? "k" : "n"}` : `${formId}:x`;
      })
      .join("|");
    const etagSource = `${page.id}|${publication.publicationVersion}|${docVersions.header ?? 0}|${docVersions.footer ?? 0}|${docVersions.styles ?? 0}|${maxComponentVersion}|${formState}`;
    const etag = '"' + createHash("sha1").update(etagSource).digest("hex").slice(0, 20) + '"';
    return { status: 200, contentType: "text/html; charset=utf-8", body, etag };
  }

  /**
   * Injects the trusted form runtime only when the document references forms
   * that resolve in the site's published map. The runtime is platform-owned
   * and served same-origin with a content-hash ETag; no user-authored script
   * ever reaches the page (product rule).
   */
  private applyFormRuntime(html: string, blocks: ContentBlock[], formsMap: Record<string, PublicFormEntry>): string {
    const referenced = collectFormIds(blocks);
    if (!referenced.some((formId) => formsMap[formId])) return html;
    return html.replace("</body>", '<script defer src="/form-runtime.js"></script></body>');
  }

  /**
   * Injects the trusted animation runtime (config JSON + GSAP vendor scripts +
   * platform runtime) only when the document actually contains animated
   * blocks. The config derives from the immutable publication snapshot, so the
   * stable ETag already covers it. No user-authored script ever reaches the
   * page — presets/triggers/easings were validated server-side at save time.
   */
  private applyAnimationRuntime(
    html: string,
    pageBlocks: ContentBlock[] | undefined,
    headerBlocks: ContentBlock[],
    footerBlocks: ContentBlock[],
  ): string {
    const configs = collectAnimationConfigs([...(pageBlocks ?? []), ...headerBlocks, ...footerBlocks]);
    if (Object.keys(configs).length === 0) return html;
    return html.replace("</body>", buildAnimationTags(configs) + "</body>");
  }

  /** The theme row bound to the site, falling back to the site's own reference. */
  private async activeTheme(site: Site): Promise<Theme | null> {
    const binding = await this.siteThemes.findOne({ where: { siteId: site.id } });
    const themeId = binding?.themeId ?? site.theme?.themeId;
    return themeId ? this.themes.findOne({ where: { id: themeId } }) : null;
  }

  async originFor(site: Site, host: string): Promise<string> {
    const primary = await this.domains.findOne({ where: { siteId: site.id, status: "verified", isPrimary: true } });
    if (primary) return (primary.sslConfigured ? "https://" : "http://") + primary.hostname;
    if (host && !/^(127\.0\.0\.1|localhost)(:\d+)?$/i.test(host)) return (serverEnv().api.publicSiteUrl.startsWith("https") ? "https://" : "http://") + host.split(":")[0];
    return serverEnv().api.publicSiteUrl.replace(/\/$/, "") + "/s/" + site.slug;
  }

  /** Preview by signed token: renders the working draft, never cacheable. */
  async renderPreview(token: string, path: string): Promise<RenderedPage> {
    const record = await this.previews.findOne({ where: { tokenHash: hashToken(token) } });
    if (!record) throw new NotFoundException({ code: "PREVIEW_NOT_FOUND", message: "This preview link is invalid" });
    if (record.expiresAt && record.expiresAt.getTime() < Date.now()) {
      throw new NotFoundException({ code: "PREVIEW_EXPIRED", message: "This preview link has expired" });
    }
    const site = await this.sites.findOne({ where: { id: record.siteId, deletedAt: IsNull() } });
    if (!site) throw new NotFoundException({ code: "PREVIEW_NOT_FOUND", message: "This preview link is invalid" });
    const page = await this.pages.findOne({
      where: record.pageId ? { id: record.pageId, siteId: site.id } : { siteId: site.id, slug: path, deletedAt: IsNull() },
    });
    if (!page) throw new NotFoundException({ code: "PAGE_NOT_FOUND", message: "Page not found" });
    const content = page.content as unknown as PageContent;
    const slots = await this.headerFooter(site, null);
    // Tokened draft previews resolve component DRAFTS when present (WYSIWYG
    // for component editing) and keep unresolved refs so the builder-style
    // warning box is visible. Public output never does either (see renderPage).
    const hydratedBody = await this.components.hydrate(site.id, content.blocks, "draft");
    const hydratedHeader = await this.components.hydrate(site.id, slots.header, "draft");
    const hydratedFooter = await this.components.hydrate(site.id, slots.footer, "draft");
    const hydratedContent: PageContent = { ...content, blocks: hydratedBody.blocks };
    const previewAllBlocks = [...hydratedBody.blocks, ...hydratedHeader.blocks, ...hydratedFooter.blocks];
    const mediaMap = await this.buildMediaMap(site.id, previewAllBlocks);
    // Preview links NEVER submit for real: public keys are stripped so the
    // renderer emits preview-mode forms and the trusted runtime shows a
    // "preview only" notice instead of posting submissions.
    const publishedForms = await this.forms.renderMap(site.id);
    const previewForms: Record<string, PublicFormEntry> = {};
    for (const [formId, entry] of Object.entries(publishedForms)) {
      previewForms[formId] = { ...entry, publicKey: null };
    }
    const origin = await this.originFor(site, "");
    const rendered = renderDocument({
      page: hydratedContent,
      seo: { title: page.title + " (preview)", robots: "noindex,nofollow" },
      site: {
        siteName: site.name,
        origin,
        path: page.slug,
        resolveMedia: (id) => mediaMap.get(id) ?? null,
        headerBlocks: hydratedHeader.blocks,
        footerBlocks: hydratedFooter.blocks,
        forms: previewForms,
      },
      tokensCss: await this.tokensCss(site.id),
      bodyClass: "yc-page yc-preview",
    });
    // Draft previews animate exactly like the published page (WYSIWYG).
    let body = this.applyAnimationRuntime(rendered, hydratedBody.blocks, hydratedHeader.blocks, hydratedFooter.blocks);
    body = this.applyFormRuntime(body, previewAllBlocks, previewForms);
    return { status: 200, contentType: "text/html; charset=utf-8", body };
  }

  /** robots.txt for a site: sitemap pointer + sensible defaults. */
  async robotsTxt(site: Site, host: string): Promise<string> {
    const origin = await this.originFor(site, host);
    return [
      "User-agent: *",
      "Allow: /",
      "Disallow: /api/",
      "Disallow: /preview/",
      "",
      "Sitemap: " + origin + "/sitemap.xml",
      "",
    ].join("\n");
  }

  /**
   * XML sitemap listing ONLY published, indexable routes of this site:
   * draft/unpublished pages, noindex pages and preview links are excluded,
   * and other tenants' routes can never leak in (query is site-scoped).
   */
  async sitemapTxt(site: Site, host: string): Promise<string> {
    const origin = (await this.originFor(site, host)).replace(/\/+$/, "");
    const pages = await this.pages.find({ where: { siteId: site.id, status: "published", deletedAt: IsNull() } });
    const seoRows = await this.seo.find({ where: { siteId: site.id } });
    const robotsByPage = new Map(seoRows.map((row) => [row.pageId, row.robots]));
    const escapeXml = (value: string) =>
      value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
    const urls: string[] = [];
    for (const page of pages) {
      if (!page.slug || page.slug.startsWith("intentional:")) continue;
      const robots = robotsByPage.get(page.id) ?? "index,follow";
      if (/noindex/i.test(robots)) continue;
      const loc = origin + (page.slug === "/" ? "/" : page.slug);
      const lastmod = (page.publishedAt ?? page.updatedAt).toISOString();
      urls.push(`  <url><loc>${escapeXml(loc)}</loc><lastmod>${lastmod}</lastmod><changefreq>weekly</changefreq></url>`);
    }
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
  }
}
