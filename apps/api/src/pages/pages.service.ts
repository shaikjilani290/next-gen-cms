import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { IsNull, LessThanOrEqual, Not, Repository } from "typeorm";
import type { PageContent } from "@yourcms/shared-types";
import {
  Page,
  PagePublication,
  PageRedirect,
  PageRevision,
  PageSeo,
  PreviewToken,
  Site,
} from "../entities";
import { ComponentsService } from "../components/components.service";
import { AuditService } from "../platform/audit.service";
import { PageContentService } from "./page-content.service";
import type {
  CreatePageDto,
  CreatePreviewLinkDto,
  ListPagesQueryDto,
  PublishPageDto,
  ReorderPagesDto,
  SchedulePageDto,
  UpdatePageDto,
} from "./pages.dto";

export function serializePage(page: Page) {
  return {
    id: page.id,
    siteId: page.siteId,
    slug: page.slug,
    title: page.title,
    status: page.status,
    isHomepage: page.isHomepage,
    isDynamic: page.isDynamic,
    collectionId: page.collectionId,
    layoutId: page.layoutId,
    sortOrder: page.sortOrder,
    publishedAt: page.publishedAt,
    version: page.version,
    createdAt: page.createdAt,
    updatedAt: page.updatedAt,
  };
}

@Injectable()
export class PagesService {
  constructor(
    @InjectRepository(Page) private readonly pages: Repository<Page>,
    @InjectRepository(PageRevision) private readonly revisions: Repository<PageRevision>,
    @InjectRepository(PagePublication) private readonly publications: Repository<PagePublication>,
    @InjectRepository(PageSeo) private readonly seo: Repository<PageSeo>,
    @InjectRepository(PageRedirect) private readonly redirects: Repository<PageRedirect>,
    @InjectRepository(PreviewToken) private readonly previewTokens: Repository<PreviewToken>,
    @InjectRepository(Site) private readonly sites: Repository<Site>,
    private readonly content: PageContentService,
    private readonly components: ComponentsService,
    private readonly audit: AuditService,
  ) {}

  async list(siteId: string, query: ListPagesQueryDto) {
    const qb = this.pages
      .createQueryBuilder("page")
      .where("page.siteId = :siteId", { siteId })
      .andWhere("page.deletedAt IS NULL");
    if (query.status) qb.andWhere("page.status = :status", { status: query.status });
    if (query.search) qb.andWhere("(page.title LIKE :search OR page.slug LIKE :search)", { search: `%${query.search}%` });
    const [items, total] = await qb
      .orderBy("page.isHomepage", "DESC")
      .addOrderBy("page.sortOrder", "ASC")
      .addOrderBy("page.createdAt", "ASC")
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize)
      .getManyAndCount();
    return { items, total };
  }

  async create(site: Site, dto: CreatePageDto, actorUserId: string): Promise<Page> {
    const id = randomUUID();
    const slug = dto.slug ? dto.slug.toLowerCase() : this.slugFromTitle(dto.title);
    await this.assertSlugFree(site.id, slug, null);
    const pageContent = dto.content
      ? this.content.assertValid(this.content.normalize(dto.content, id, dto.title))
      : this.content.emptyContent(id, dto.title);
    const pageCount = await this.pages.count({ where: { siteId: site.id, deletedAt: IsNull() } });
    const isHomepage = dto.isHomepage ?? pageCount === 0;
    if (isHomepage) await this.pages.update({ siteId: site.id }, { isHomepage: false });
    const page = await this.pages.save(
      this.pages.create({
        id,
        siteId: site.id,
        slug,
        title: dto.title,
        status: "draft",
        isHomepage,
        isDynamic: false,
        collectionId: null,
        content: pageContent as unknown as Record<string, unknown>,
        layoutId: pageContent.settings.layout,
        sourceThemeId: null,
        sortOrder: pageCount,
        lastEditedByUserId: actorUserId,
        createdByUserId: actorUserId,
      }),
    );
    await this.snapshot(page, "manual", actorUserId, "Page created");
    await this.audit.record({
      action: "page.created",
      actorUserId,
      siteId: site.id,
      organizationId: site.organizationId,
      resourceType: "page",
      resourceId: page.id,
      metadata: { slug },
    });
    return page;
  }

  async find(siteId: string, pageId: string): Promise<Page> {
    const page = await this.pages.findOne({ where: { id: pageId, siteId, deletedAt: IsNull() } });
    if (!page) throw new NotFoundException({ code: "PAGE_NOT_FOUND", message: "Page not found" });
    return page;
  }

  async findBySlug(siteId: string, slug: string): Promise<Page | null> {
    return this.pages.findOne({ where: { siteId, slug, deletedAt: IsNull() } });
  }

  async update(site: Site, page: Page, dto: UpdatePageDto, actorUserId: string): Promise<Page> {
    if (dto.expectedVersion !== undefined && dto.expectedVersion !== page.version) {
      throw new ConflictException({
        code: "VERSION_CONFLICT",
        message: "This page changed since you opened it. Reload to get the latest version.",
        details: { expected: dto.expectedVersion, actual: page.version },
      });
    }
    const title = dto.title ?? page.title;
    if (dto.slug && dto.slug.toLowerCase() !== page.slug) {
      const slug = dto.slug.toLowerCase();
      await this.assertSlugFree(site.id, slug, page.id);
      await this.recordRedirect(site.id, page.slug, slug);
      page.slug = slug;
    }
    if (dto.title) page.title = dto.title;
    if (dto.status) page.status = dto.status;
    if (dto.content) {
      page.content = this.content.assertValid(this.content.normalize(dto.content, page.id, title)) as unknown as Record<string, unknown>;
      page.layoutId = (page.content as unknown as PageContent).settings.layout;
    }
    if (dto.isHomepage === true) {
      await this.pages.update({ siteId: site.id }, { isHomepage: false });
      page.isHomepage = true;
    } else if (dto.isHomepage === false) {
      page.isHomepage = false;
    }
    page.lastEditedByUserId = actorUserId;
    page.version += 1;
    const saved = await this.pages.save(page);
    if (dto.content) await this.snapshot(saved, "autosave", actorUserId, dto.label ?? null);
    return saved;
  }

  async remove(siteId: string, page: Page, actorUserId: string): Promise<void> {
    if (page.isHomepage) {
      throw new BadRequestException({ code: "HOMEPAGE_PROTECTED", message: "Choose another homepage before deleting this page" });
    }
    const active = await this.publications.findOne({ where: { pageId: page.id, isActive: true } });
    if (active) await this.publications.update({ pageId: page.id, isActive: true }, { isActive: false });
    page.deletedAt = new Date();
    page.status = "archived";
    await this.pages.save(page);
    await this.audit.record({
      action: "page.deleted",
      actorUserId,
      siteId,
      resourceType: "page",
      resourceId: page.id,
    });
  }

  // ---------------------------------------------------------------- revisions

  async snapshot(
    page: Page,
    kind: PageRevision["kind"],
    actorUserId: string | null,
    label: string | null,
  ): Promise<PageRevision> {
    const latest = await this.revisions.findOne({ where: { pageId: page.id }, order: { revisionNumber: "DESC" } });
    const revision = await this.revisions.save(
      this.revisions.create({
        id: randomUUID(),
        pageId: page.id,
        revisionNumber: (latest?.revisionNumber ?? 0) + 1,
        content: page.content,
        label,
        kind,
        createdByUserId: actorUserId,
      }),
    );
    // Keep history bounded: the newest 100 revisions per page.
    // MySQL rejects OFFSET without LIMIT, so the cutoff is expressed as a
    // revision number: keep the newest 100, delete anything older.
    const pageRevisionNumber = revision.revisionNumber - 99;
    const excess = pageRevisionNumber > 0 ? await this.revisions.find({
      where: { pageId: page.id, revisionNumber: LessThanOrEqual(pageRevisionNumber) },
      select: ["id"],
    }) : [];
    if (excess.length > 0) await this.revisions.delete(excess.map((row) => row.id));
    return revision;
  }

  async listRevisions(siteId: string, pageId: string) {
    await this.find(siteId, pageId);
    return this.revisions.find({ where: { pageId }, order: { revisionNumber: "DESC" }, take: 100 });
  }

  async restoreRevision(site: Site, page: Page, revisionId: string, actorUserId: string, label?: string): Promise<Page> {
    const revision = await this.revisions.findOne({ where: { id: revisionId, pageId: page.id } });
    if (!revision) throw new NotFoundException({ code: "REVISION_NOT_FOUND", message: "Revision not found" });
    page.content = revision.content;
    page.lastEditedByUserId = actorUserId;
    page.status = page.status === "published" ? "draft" : page.status;
    const saved = await this.pages.save(page);
    await this.snapshot(saved, "restore", actorUserId, label ?? `Restored revision #${revision.revisionNumber}`);
    await this.audit.record({
      action: "page.revision_restored",
      actorUserId,
      siteId: site.id,
      organizationId: site.organizationId,
      resourceType: "page",
      resourceId: page.id,
      metadata: { revisionNumber: revision.revisionNumber },
    });
    return saved;
  }

  // ----------------------------------------------------------------- publish

  async publish(site: Site, page: Page, actorUserId: string, dto: PublishPageDto) {
    const content = this.content.assertValid(page.content);
    // Publish-dependency validation (ADR-020): every linked component reference
    // must exist on this site and must not be archived.
    await this.components.assertRefsPublishable(site.id, content.blocks);
    const seoRow = await this.seo.findOne({ where: { pageId: page.id } });
    if (dto.createRevision !== false) await this.snapshot(page, "publish", actorUserId, dto.notes ?? null);
    await this.publications.update({ pageId: page.id, isActive: true }, { isActive: false });
    const latest = await this.publications.findOne({ where: { pageId: page.id }, order: { publicationVersion: "DESC" } });
    const publication = await this.publications.save(
      this.publications.create({
        id: randomUUID(),
        pageId: page.id,
        siteId: site.id,
        revisionId: null,
        content: content as unknown as Record<string, unknown>,
        seo: seoRow ? await this.seoSnapshot(seoRow) : null,
        publicationVersion: (latest?.publicationVersion ?? 0) + 1,
        isActive: true,
        scheduledFor: null,
        publishedByUserId: actorUserId,
      }),
    );
    const now = new Date();
    page.status = "published";
    page.publishedAt = now;
    await this.pages.save(page);
    // Persist the site-level publication flags: the public site resolver only
    // serves sites that are live, and it re-reads them from the database.
    site.published = true;
    site.status = "live";
    site.lastPublishedAt = now;
    if (!site.firstPublishedAt) site.firstPublishedAt = now;
    await this.sites.save(site);
    await this.audit.record({
      action: "page.published",
      actorUserId,
      siteId: site.id,
      organizationId: site.organizationId,
      resourceType: "page",
      resourceId: page.id,
      metadata: { publicationVersion: publication.publicationVersion, slug: page.slug },
    });
    return publication;
  }

  async unpublish(site: Site, page: Page, actorUserId: string) {
    await this.publications.update({ pageId: page.id, isActive: true }, { isActive: false });
    page.status = "draft";
    await this.pages.save(page);
    await this.audit.record({
      action: "page.unpublished",
      actorUserId,
      siteId: site.id,
      organizationId: site.organizationId,
      resourceType: "page",
      resourceId: page.id,
    });
  }

  async schedule(site: Site, page: Page, actorUserId: string, dto: SchedulePageDto) {
    const when = new Date(dto.scheduledFor);
    if (Number.isNaN(when.getTime())) throw new BadRequestException({ code: "INVALID_DATE", message: "Invalid schedule date" });
    if (when.getTime() < Date.now() + 30_000) {
      throw new BadRequestException({ code: "INVALID_DATE", message: "Schedule at least a minute in the future" });
    }
    this.content.assertValid(page.content);
    await this.publications.update({ pageId: page.id, isActive: false, scheduledFor: Not(IsNull()) }, { scheduledFor: null });
    const latest = await this.publications.findOne({ where: { pageId: page.id }, order: { publicationVersion: "DESC" } });
    const publication = await this.publications.save(
      this.publications.create({
        id: randomUUID(),
        pageId: page.id,
        siteId: site.id,
        revisionId: null,
        content: page.content,
        seo: null,
        publicationVersion: (latest?.publicationVersion ?? 0) + 1,
        isActive: false,
        scheduledFor: when,
        publishedByUserId: actorUserId,
      }),
    );
    await this.audit.record({
      action: "page.scheduled",
      actorUserId,
      siteId: site.id,
      organizationId: site.organizationId,
      resourceType: "page",
      resourceId: page.id,
      metadata: { scheduledFor: when.toISOString(), notes: dto.notes ?? null },
    });
    return publication;
  }

  /** Promote every due publication (called by the scheduler and the worker). */
  async publishDue(now = new Date()): Promise<number> {
    const due = await this.publications
      .createQueryBuilder("pub")
      .where("pub.scheduledFor IS NOT NULL")
      .andWhere("pub.scheduledFor <= :now", { now })
      .getMany();
    let count = 0;
    for (const publication of due) {
      await this.publications.update({ pageId: publication.pageId, isActive: true }, { isActive: false });
      publication.isActive = true;
      publication.scheduledFor = null;
      await this.publications.save(publication);
      await this.pages.update({ id: publication.pageId }, { status: "published", publishedAt: now });
      // A scheduled publish must also make the site publicly servable.
      const scheduledSite = await this.sites.findOne({ where: { id: publication.siteId } });
      if (scheduledSite && (!scheduledSite.published || scheduledSite.status !== "live")) {
        scheduledSite.published = true;
        scheduledSite.status = "live";
        scheduledSite.lastPublishedAt = now;
        if (!scheduledSite.firstPublishedAt) scheduledSite.firstPublishedAt = now;
        await this.sites.save(scheduledSite);
      }
      count += 1;
    }
    return count;
  }

  async listPublications(siteId: string, pageId: string) {
    await this.find(siteId, pageId);
    return this.publications.find({ where: { pageId }, order: { publicationVersion: "DESC" }, take: 50 });
  }

  // ------------------------------------------------------------ preview links

  async createPreviewLink(siteId: string, pageId: string | null, actorUserId: string, dto: CreatePreviewLinkDto) {
    const token = randomBytes(24).toString("base64url");
    const minutes = dto.expiresInMinutes ?? 120;
    const record = await this.previewTokens.save(
      this.previewTokens.create({
        id: randomUUID(),
        siteId,
        pageId,
        tokenHash: createHash("sha256").update(token).digest("hex"),
        expiresAt: new Date(Date.now() + minutes * 60_000),
        revokedAt: null,
        createdByUserId: actorUserId,
      }),
    );
    return { token, expiresAt: record.expiresAt, pageId, siteId };
  }

  async resolvePreviewToken(token: string) {
    const hash = createHash("sha256").update(token).digest("hex");
    const record = await this.previewTokens.findOne({ where: { tokenHash: hash } });
    if (!record || record.revokedAt || record.expiresAt.getTime() < Date.now()) return null;
    return record;
  }

  async reorder(siteId: string, dto: ReorderPagesDto): Promise<void> {
    for (const item of dto.items) {
      await this.pages.update({ id: item.id, siteId }, { sortOrder: item.sortOrder });
    }
  }

  // -------------------------------------------------------------------- utils

  slugFromTitle(title: string): string {
    const base = title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80);
    return `/${base || "page"}`;
  }

  private async assertSlugFree(siteId: string, slug: string, exceptPageId: string | null): Promise<void> {
    // /c/ is a reserved public prefix for dynamic collection routes (ADR-022):
    // collection routes register before the page catch-all, so a page could
    // never be reached there — reject the collision at save time.
    if (slug === "/c" || slug.startsWith("/c/")) {
      throw new BadRequestException({
        code: "RESERVED_SLUG",
        message: "The /c/ address space is reserved for collection routes — choose another page address",
      });
    }
    const qb = this.pages.createQueryBuilder("page").where("page.siteId = :siteId AND page.slug = :slug", { siteId, slug });
    if (exceptPageId) qb.andWhere("page.id <> :exceptPageId", { exceptPageId });
    if (await qb.getExists()) {
      throw new ConflictException({ code: "SLUG_TAKEN", message: `The page address ${slug} is already used` });
    }
  }

  private async recordRedirect(siteId: string, from: string, to: string): Promise<void> {
    const existing = await this.redirects.findOne({ where: { siteId, fromPath: from } });
    if (existing) {
      existing.toPath = to;
      existing.isActive = true;
      await this.redirects.save(existing);
      return;
    }
    await this.redirects.save(
      this.redirects.create({ id: randomUUID(), siteId, fromPath: from, toPath: to, statusCode: 301, isActive: true }),
    );
  }

  private async seoSnapshot(row: PageSeo): Promise<Record<string, unknown>> {
    return {
      title: row.title,
      description: row.description,
      canonical: row.canonical,
      robots: row.robots,
      openGraph: row.openGraph,
      ogImageUrl: row.ogImageUrl,
      twitterCard: row.twitterCard,
    };
  }
}
