import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { JwtAuthGuard } from "../auth/auth.guard";
import { PermissionsGuard, RequirePermissions } from "../auth/permissions.guard";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { CurrentOrganization, OrganizationContextGuard } from "../tenants/organization.guard";
import { CurrentSite, SiteContext, SiteContextGuard } from "../tenants/site-context.guard";
import type { AuthenticatedUser } from "../auth/types";
import type { OrgContext } from "../tenants/organization.guard";
import { paginate } from "../common/pagination";
import { AddDomainDto, CreateSiteDto, ListSitesQueryDto, UpdateDomainDto, UpdateSiteDto } from "./sites.dto";
import { serializeSite } from "./site-serializer";
import { SitesService } from "./sites.service";

@ApiTags("sites")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller("organizations/:organizationId/sites")
export class OrganizationSitesController {
  constructor(private readonly sites: SitesService) {}

  @Get()
  @RequirePermissions("site:read")
  @UseGuards(OrganizationContextGuard)
  @ApiOperation({ summary: "List websites of an organization" })
  async list(@CurrentOrganization() org: OrgContext, @Query() query: ListSitesQueryDto) {
    const { items, total } = await this.sites.list(org.organization.id, query);
    return paginate(items.map(serializeSite), total, query.page, query.pageSize);
  }

  @Post()
  @RequirePermissions("site:create")
  @UseGuards(OrganizationContextGuard)
  @ApiOperation({ summary: "Create a website" })
  async create(
    @CurrentOrganization() org: OrgContext,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateSiteDto,
  ) {
    const site = await this.sites.create(org.organization.id, user.userId, dto);
    return serializeSite(site);
  }
}

@ApiTags("sites")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, SiteContextGuard, PermissionsGuard)
@Controller("sites/:siteId")
export class SiteController {
  constructor(private readonly sites: SitesService) {}

  @Get()
  @RequirePermissions("site:read")
  @ApiOperation({ summary: "Read one website" })
  async get(@CurrentSite() context: SiteContext) {
    return { site: serializeSite(context.site), role: context.orgRole, siteRole: context.siteRole };
  }

  @Patch()
  @RequirePermissions("site:manage")
  @ApiOperation({ summary: "Update website settings" })
  async update(
    @CurrentSite() context: SiteContext,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateSiteDto,
  ) {
    const site = await this.sites.update(context.site, dto, user.userId);
    return serializeSite(site);
  }

  @Delete()
  @HttpCode(204)
  @RequirePermissions("site:delete")
  @ApiOperation({ summary: "Archive a website" })
  async archive(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser) {
    await this.sites.archive(context.site, user.userId);
  }

  @Get("domains")
  @RequirePermissions("site:read")
  @ApiOperation({ summary: "List custom domains" })
  async listDomains(@CurrentSite() context: SiteContext) {
    return { items: await this.sites.listDomains(context.site.id) };
  }

  @Post("domains")
  @RequirePermissions("domain:manage")
  @ApiOperation({ summary: "Attach a custom domain" })
  async addDomain(
    @CurrentSite() context: SiteContext,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AddDomainDto,
  ) {
    return this.sites.addDomain(context.site, dto, user.userId);
  }

  @Patch("domains/:domainId")
  @RequirePermissions("domain:manage")
  @ApiOperation({ summary: "Update a custom domain" })
  async updateDomain(
    @CurrentSite() context: SiteContext,
    @Param("domainId") domainId: string,
    @Body() dto: UpdateDomainDto,
  ) {
    return this.sites.updateDomain(context.site.id, domainId, dto);
  }

  @Delete("domains/:domainId")
  @HttpCode(204)
  @RequirePermissions("domain:manage")
  @ApiOperation({ summary: "Detach a custom domain" })
  async removeDomain(@CurrentSite() context: SiteContext, @Param("domainId") domainId: string) {
    await this.sites.removeDomain(context.site.id, domainId);
  }

  @Get("settings")
  @RequirePermissions("site:read")
  @ApiOperation({ summary: "Read website settings" })
  async readSettings(@CurrentSite() context: SiteContext) {
    return this.sites.readSettings(context.site.id);
  }

  @Patch("settings/:key")
  @RequirePermissions("site:manage")
  @ApiOperation({ summary: "Write one website settings group" })
  async writeSetting(
    @CurrentSite() context: SiteContext,
    @Param("key") key: string,
    @Body() value: Record<string, unknown>,
  ) {
    return this.sites.writeSetting(context.site.id, key, value);
  }
}
