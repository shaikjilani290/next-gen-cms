import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { GlobalStyles, MediaFile, Page, PageRedirect, PageSeo, PreviewToken, Site, SiteDomain, SiteTheme, Theme } from "../entities";
import { ThemesModule } from "../themes/themes.module";
import { PublicRenderService } from "./public-render.service";
import { PublicSiteController } from "./public-site.controller";
import { SiteResolverService } from "./site-resolver.service";

@Module({
  imports: [
    TypeOrmModule.forFeature([Site, SiteDomain, Page, PageSeo, PageRedirect, MediaFile, SiteTheme, GlobalStyles, Theme, PreviewToken]),
    ThemesModule,
  ],
  controllers: [PublicSiteController],
  providers: [SiteResolverService, PublicRenderService],
  exports: [SiteResolverService, PublicRenderService],
})
export class PublicSiteModule {}
