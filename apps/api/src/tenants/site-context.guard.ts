import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Request } from "express";
import { IsNull, Repository } from "typeorm";
import { Organization, OrganizationMember, Site, SiteMember } from "../entities";
import type { AuthenticatedUser } from "../auth/types";
import { RbacService } from "../auth/rbac.service";

export interface SiteContext {
  site: Site;
  organization: Organization;
  orgRole: string;
  siteRole: string | null;
}

/**
 * Resolves `:siteId` from the URL and verifies the caller belongs to the
 * owning organization (or was explicitly granted the site). A tenant id is
 * NEVER trusted from the client without this membership check - foreign or
 * unknown ids answer 404 so the existence of other tenants is not leaked.
 */
@Injectable()
export class SiteContextGuard implements CanActivate {
  constructor(
    @InjectRepository(Site) private readonly sites: Repository<Site>,
    @InjectRepository(Organization) private readonly orgs: Repository<Organization>,
    @InjectRepository(OrganizationMember) private readonly orgMembers: Repository<OrganizationMember>,
    @InjectRepository(SiteMember) private readonly siteMembers: Repository<SiteMember>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthenticatedUser; siteContext?: SiteContext }>();
    const user = request.user;
    if (!user) throw new ForbiddenException({ code: "AUTH_REQUIRED", message: "Authentication required" });
    const siteId = String(request.params.siteId ?? request.params.site ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(siteId)) {
      throw new NotFoundException({ code: "SITE_NOT_FOUND", message: "Site not found" });
    }
    const site = await this.sites.findOne({ where: { id: siteId, deletedAt: IsNull() } });
    if (!site) throw new NotFoundException({ code: "SITE_NOT_FOUND", message: "Site not found" });
    const organization = await this.orgs.findOne({ where: { id: site.organizationId } });
    if (!organization) throw new NotFoundException({ code: "SITE_NOT_FOUND", message: "Site not found" });

    let orgRole: string | null = null;
    if (user.isSuperAdmin) {
      orgRole = "super_admin";
    } else {
      const membership = await this.orgMembers.findOne({
        where: { userId: user.userId, organizationId: organization.id, status: "active" },
      });
      orgRole = membership?.roleSlug ?? null;
    }

    const siteMembership = await this.siteMembers.findOne({
      where: { siteId: site.id, userId: user.userId, status: "active" },
    });

    if (!orgRole && !siteMembership) {
      throw new NotFoundException({ code: "SITE_NOT_FOUND", message: "Site not found" });
    }
    if (site.status === "suspended" && !user.isSuperAdmin) {
      throw new ForbiddenException({ code: "SITE_SUSPENDED", message: "This site is suspended" });
    }

    // Org owners/admins manage every site of the org; site members get their
    // explicitly granted role; an org-level "editor" keeps editor powers.
    const orgLevelSiteRole = orgRole && ["owner", "site_admin"].includes(orgRole) ? orgRole : null;
    const inheritedEditor = orgRole === "editor" ? "editor" : null;
    const effectiveRole = user.isSuperAdmin
      ? "super_admin"
      : orgLevelSiteRole ?? siteMembership?.roleSlug ?? inheritedEditor ?? "viewer";

    request.siteContext = {
      site,
      organization,
      orgRole: orgRole ?? "viewer",
      siteRole: siteMembership?.roleSlug ?? null,
    };
    user.siteId = site.id;
    user.siteRole = effectiveRole;
    user.organizationId = organization.id;
    user.orgRole = effectiveRole;
    user.permissions = RbacService.permissionsForRole(effectiveRole);
    return true;
  }
}

export const CurrentSite = createParamDecorator((_data: unknown, ctx: ExecutionContext): SiteContext => {
  const request = ctx.switchToHttp().getRequest<{ siteContext: SiteContext }>();
  return request.siteContext;
});

