import { Module } from "@nestjs/common";
import { ComponentsModule } from "../components/components.module";
import { FormsModule } from "../forms/forms.module";
import { CollectionsModule } from "../collections/collections.module";
import { TypeOrmModule } from "@nestjs/typeorm";
import { GlobalStyles, MediaFile, Page, PagePublication, PageRedirect, PageSeo, PreviewToken, Site, SiteDomain, SiteTheme, Theme } from "../entities";
import { DocumentsModule } from "../documents/documents.module";
import { StorageModule } from "../storage/storage.module";
import { ThemesModule } from "../themes/themes.module";
import { PublicRenderService } from "./public-render.service";
import { SiteResolverService } from "./site-resolver.service";

/**
 * The public routes are mounted at the API root by `mountPublicRoutes` (see
 * public-routes.ts) instead of being registered as a Nest controller, because
 * they must live outside the /api/v1 global prefix and its catch-all would
 * otherwise shadow the versioned API routes.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([Site, SiteDomain, Page, PagePublication, PageSeo, PageRedirect, MediaFile, SiteTheme, GlobalStyles, Theme, PreviewToken]),
    ThemesModule,
    StorageModule,
    ComponentsModule,
    FormsModule,
    CollectionsModule,
    DocumentsModule,
  ],
  providers: [SiteResolverService, PublicRenderService],
  exports: [SiteResolverService, PublicRenderService],
})
export class PublicSiteModule {}
