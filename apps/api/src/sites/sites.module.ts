import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Site, SiteDomain, SiteSetting } from "../entities";
import { OrganizationSitesController, SiteController } from "./sites.controller";
import { SitesService } from "./sites.service";

@Module({
  imports: [TypeOrmModule.forFeature([Site, SiteDomain, SiteSetting])],
  controllers: [OrganizationSitesController, SiteController],
  providers: [SitesService],
  exports: [SitesService],
})
export class SitesModule {}
