import { Global, Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Site, SiteDomain, SiteMember, Organization, OrganizationMember } from "../entities";
import { SiteContextGuard } from "./site-context.guard";
import { OrganizationContextGuard } from "./organization.guard";
import { SlugService } from "./slug.service";

/**
 * Tenant resolution shared by every module. Global guards are instantiated once
 * per module, so the repositories they inject are registered in this @Global
 * module and re-exported — otherwise Nest cannot build a guard inside a module
 * that never imported the entity itself.
 */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([Site, SiteDomain, SiteMember, Organization, OrganizationMember])],
  providers: [SiteContextGuard, OrganizationContextGuard, SlugService],
  exports: [SiteContextGuard, OrganizationContextGuard, SlugService, TypeOrmModule],
})
export class TenantsModule {}
