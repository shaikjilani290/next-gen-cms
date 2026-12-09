import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { randomUUID } from "node:crypto";
import { IsNull, Repository } from "typeorm";
import { AuditService } from "../platform/audit.service";
import { Site, SiteDomain, SiteSetting } from "../entities";
import { SlugService, slugify } from "../tenants/slug.service";
import type { AddDomainDto, CreateSiteDto, ListSitesQueryDto, UpdateDomainDto, UpdateSiteDto } from "./sites.dto";

const HOSTNAME_RE = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

@Injectable()
export class SitesService {
  constructor(
    @InjectRepository(Site) private readonly sites: Repository<Site>,
    @InjectRepository(SiteDomain) private readonly domains: Repository<SiteDomain>,
    @InjectRepository(SiteSetting) private readonly settings: Repository<SiteSetting>,
    private readonly slugs: SlugService,
    private readonly audit: AuditService,
  ) {}

  async list(organizationId: string, query: ListSitesQueryDto) {
    const where: Record<string, unknown> = { organizationId, deletedAt: IsNull() };
    if (query.status) where.status = query.status;
    const qb = this.sites.createQueryBuilder("site").where(where);
    if (query.search) {
      qb.andWhere("(site.name LIKE :search OR site.slug LIKE :search)", { search: `%${query.search}%` });
    }
    const [items, total] = await qb
      .orderBy("site.createdAt", "DESC")
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize)
      .getManyAndCount();
    return { items, total };
  }

  async create(organizationId: string, actorUserId: string, dto: CreateSiteDto): Promise<Site> {
    const slug = dto.slug ? slugify(dto.slug) : await this.slugs.uniqueSiteSlug(dto.name);
    if (slug.length < 2) throw new BadRequestException({ code: "INVALID_SLUG", message: "Slug must be at least 2 characters" });
    if (dto.slug && SlugService.isReserved(slug)) {
      throw new ConflictException({ code: "SLUG_RESERVED", message: `"${slug}" is reserved — choose another address` });
    }
    const existing = await this.sites.findOne({ where: { slug }, withDeleted: true });
    if (existing) throw new ConflictException({ code: "SLUG_TAKEN", message: `"${slug}" is already taken` });
    const site = await this.sites.save(
      this.sites.create({
        id: randomUUID(),
        organizationId,
        name: dto.name.trim(),
        slug,
        category: dto.category ?? null,
        description: dto.description ?? null,
        status: "draft",
        published: false,
        visibility: "private",
        contentVersion: 1,
        version: 1,
      }),
    );
    await this.settings.save(
      this.settings.create({ id: randomUUID(), siteId: site.id, key: "general", value: { locale: "en", timezone: "UTC" } }),
    );
    await this.audit.record({
      action: "site.created",
      actorUserId,
      organizationId,
      siteId: site.id,
      resourceType: "site",
      resourceId: site.id,
    });
    return site;
  }

  find(siteId: string): Promise<Site> {
    return this.sites.findOneOrFail({ where: { id: siteId, deletedAt: IsNull() } });
  }

  async update(site: Site, dto: UpdateSiteDto, actorUserId: string): Promise<Site> {
    if (dto.name !== undefined) site.name = dto.name.trim();
    if (dto.category !== undefined) site.category = dto.category;
    if (dto.description !== undefined) site.description = dto.description;
    if (dto.visibility !== undefined) site.visibility = dto.visibility;
    await this.sites.save(site);
    await this.audit.record({
      action: "site.updated",
      actorUserId,
      organizationId: site.organizationId,
      siteId: site.id,
      resourceType: "site",
      resourceId: site.id,
      metadata: { fields: Object.keys(dto) },
    });
    return site;
  }

  async archive(site: Site, actorUserId: string): Promise<void> {
    site.status = "archived";
    site.published = false;
    site.deletedAt = new Date();
    await this.sites.save(site);
    await this.audit.record({
      action: "site.archived",
      actorUserId,
      organizationId: site.organizationId,
      siteId: site.id,
      resourceType: "site",
      resourceId: site.id,
    });
  }

  async listDomains(siteId: string): Promise<SiteDomain[]> {
    return this.domains.find({ where: { siteId }, order: { createdAt: "ASC" } });
  }

  async addDomain(site: Site, dto: AddDomainDto, actorUserId: string): Promise<SiteDomain> {
    const hostname = dto.hostname.trim().toLowerCase();
    if (!HOSTNAME_RE.test(hostname)) {
      throw new BadRequestException({ code: "INVALID_HOSTNAME", message: "Enter a valid domain like www.example.com" });
    }
    const taken = await this.domains.findOne({ where: { hostname } });
    if (taken) throw new ConflictException({ code: "DOMAIN_TAKEN", message: "That domain is already attached" });
    const domain = await this.domains.save(
      this.domains.create({
        id: randomUUID(),
        siteId: site.id,
        hostname,
        status: dto.status ?? "pending",
        verificationToken: randomUUID().replace(/-/g, ""),
        isPrimary: dto.isPrimary ?? false,
        redirectToPrimary: false,
        sslConfigured: false,
      }),
    );
    await this.audit.record({
      action: "site.domain_added",
      actorUserId,
      organizationId: site.organizationId,
      siteId: site.id,
      resourceType: "site_domain",
      resourceId: domain.id,
      metadata: { hostname },
    });
    return domain;
  }

  async updateDomain(siteId: string, domainId: string, dto: UpdateDomainDto): Promise<SiteDomain> {
    const domain = await this.domains.findOne({ where: { id: domainId, siteId } });
    if (!domain) throw new NotFoundException({ code: "DOMAIN_NOT_FOUND", message: "Domain not found" });
    if (dto.status) {
      domain.status = dto.status;
      if (dto.status === "verified") domain.verifiedAt = new Date();
    }
    if (dto.redirectToPrimary !== undefined) domain.redirectToPrimary = dto.redirectToPrimary;
    if (dto.isPrimary) {
      await this.domains.update({ siteId }, { isPrimary: false });
      domain.isPrimary = true;
    }
    return this.domains.save(domain);
  }

  async removeDomain(siteId: string, domainId: string): Promise<void> {
    const domain = await this.domains.findOne({ where: { id: domainId, siteId } });
    if (!domain) throw new NotFoundException({ code: "DOMAIN_NOT_FOUND", message: "Domain not found" });
    await this.domains.remove(domain);
  }

  async readSettings(siteId: string) {
    const rows = await this.settings.find({ where: { siteId } });
    return Object.fromEntries(rows.map((row) => [row.key, row.value]));
  }

  async writeSetting(siteId: string, key: string, value: Record<string, unknown>) {
    const existing = await this.settings.findOne({ where: { siteId, key } });
    if (existing) {
      existing.value = value;
      return this.settings.save(existing);
    }
    return this.settings.save(this.settings.create({ id: randomUUID(), siteId, key, value }));
  }
}
