import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { IsNull, Repository } from "typeorm";
import { serverEnv } from "@yourcms/config";
import { Site, SiteDomain } from "../entities";

export interface ResolvedHost {
  site: Site;
  /** How the site was found - useful for diagnostics and redirects. */
  via: "domain" | "subdomain" | "path";
  /** Set when the resolved domain asks for a different canonical origin. */
  redirectTo?: string;
}

/**
 * Host-based tenant resolution for public traffic.
 *
 * Order: verified custom domain -> platform subdomain -> /s/<slug> path.
 * Only a site that is live and published can serve public traffic; anything
 * else answers 404 so unpublished tenants are not discoverable.
 */
@Injectable()
export class SiteResolverService {
  constructor(
    @InjectRepository(Site) private readonly sites: Repository<Site>,
    @InjectRepository(SiteDomain) private readonly domains: Repository<SiteDomain>,
  ) {}

  private static normaliseHost(host: string): string {
    return host
      .toLowerCase()
      .replace(/:d+$/, "")
      .replace(/^www./, "")
      .replace(/.$/, "");
  }

  /** Subdomain portion relative to the platform root domain, or null. */
  private static subdomainSlug(host: string): string | null {
    const root = SiteResolverService.normaliseHost(serverEnv().api.publicSiteUrl.replace(/^https?:\/\//, ""));
    const clean = SiteResolverService.normaliseHost(host);
    if (!root || clean === root) return null;
    if (clean.endsWith("." + root)) {
      const prefix = clean.slice(0, -(root.length + 1));
      // Only single-label subdomains are tenant slugs.
      if (prefix && !prefix.includes(".")) return prefix;
    }
    return null;
  }

  async resolveByHost(host: string): Promise<ResolvedHost | null> {
    const clean = SiteResolverService.normaliseHost(host || "");
    if (clean) {
      const domain = await this.domains.findOne({ where: { hostname: clean, status: "verified" } });
      if (domain) {
        const site = await this.sites.findOne({ where: { id: domain.siteId, deletedAt: IsNull() } });
        if (site && this.canServe(site)) return { site, via: "domain" };
      }
      const slug = SiteResolverService.subdomainSlug(clean);
      if (slug) {
        const site = await this.sites.findOne({ where: { slug, deletedAt: IsNull() } });
        if (site && this.canServe(site)) return { site, via: "subdomain" };
      }
    }
    return null;
  }

  async resolveBySlug(slug: string): Promise<ResolvedHost | null> {
    const site = await this.sites.findOne({ where: { slug, deletedAt: IsNull() } });
    if (!site || !this.canServe(site)) return null;
    return { site, via: "path" };
  }

  /** Public origin for a site: verified primary domain, else subdomain, else local. */
  async originFor(site: Site): Promise<{ origin: string; hostname: string }> {
    const domain = await this.domains.findOne({
      where: { siteId: site.id, status: "verified", isPrimary: true },
    });
    if (domain) {
      const scheme = domain.sslConfigured ? "https" : "http";
      return { origin: scheme + "://" + domain.hostname, hostname: domain.hostname };
    }
    const env = serverEnv();
    const base = env.api.publicSiteUrl.replace(/\/$/, "");
    const rootHost = SiteResolverService.normaliseHost(base.replace(/^https?:\/\//, ""));
    if (rootHost && rootHost.includes(".")) {
      return { origin: base.replace("://" + rootHost, "://" + site.slug + "." + rootHost), hostname: site.slug + "." + rootHost };
    }
    return { origin: base, hostname: rootHost };
  }

  private canServe(site: Site): boolean {
    return !site.deletedAt && site.published && site.status === "live";
  }
}
