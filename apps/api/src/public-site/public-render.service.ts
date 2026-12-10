import { Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { createHash, randomUUID } from "node:crypto";
import { IsNull, Repository } from "typeorm";
import { getBranding, serverEnv } from "@yourcms/config";
import { blockRegistry } from "@yourcms/block-registry";
import { tokensToCss } from "@yourcms/design-tokens";
import { renderDocument, renderPageBody, type MediaResolver } from "@yourcms/renderer";
import { planThemeInstall } from "@yourcms/theme-engine";
import type { ContentBlock, PageContent, SeoSettings } from "@yourcms/shared-types";
import { GlobalStyles, MediaFile, Page, PagePublication, PageRedirect, PageSeo, PreviewToken, Site, SiteDomain, SiteTheme, Theme } from "../entities";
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
    const binding = await this.siteThemes.findOne({ where: { siteId: site.id } });
    const header = (binding?.headerOverride as { blocks?: ContentBlock[] } | null)?.blocks;
    const footer = (binding?.footerOverride as { blocks?: ContentBlock[] } | null)?.blocks;
    if (header || footer) return { header: header ?? [], footer: footer ?? [] };
    if (!themeRow) return { header: [], footer: [] };
    const loaded = this.catalog.find(themeRow.slug);
    if (!loaded) return { header: [], footer: [] };
    const plan = planThemeInstall(loaded.manifest, { registry: blockRegistry, existingPageSlugs: [], planSlugs: ["free"] });
    const layout = plan.layouts[0];
    return { header: layout?.headerBlocks ?? [], footer: layout?.footerBlocks ?? [] };
  }

  private async tokensCss(siteId: string): Promise<string> {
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
    const mediaMap = await this.buildMediaMap(site.id, [...content.blocks, ...slots.header, ...slots.footer]);
    const resolvedOrigin = await this.originFor(site, host);

    const body = renderDocument({
      page: content,
      seo,
      site: {
        siteName: site.name,
        origin: resolvedOrigin,
        path: page.slug === "/" ? "/" : page.slug,
        resolveMedia: (id) => mediaMap.get(id) ?? null,
        headerBlocks: slots.header,
        footerBlocks: slots.footer,
      },
      tokensCss: await this.tokensCss(site.id),
    });
    const etag = '"' + randomUUID().slice(0, 8) + "-" + publication.publicationVersion + '"';
    return { status: 200, contentType: "text/html; charset=utf-8", body, etag };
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
    const mediaMap = await this.buildMediaMap(site.id, [...content.blocks, ...slots.header, ...slots.footer]);
    const origin = await this.originFor(site, "");
    const body = renderDocument({
      page: content,
      seo: { title: page.title + " (preview)", robots: "noindex,nofollow" },
      site: {
        siteName: site.name,
        origin,
        path: page.slug,
        resolveMedia: (id) => mediaMap.get(id) ?? null,
        headerBlocks: slots.header,
        footerBlocks: slots.footer,
      },
      tokensCss: await this.tokensCss(site.id),
      bodyClass: "yc-page yc-preview",
    });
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
}
