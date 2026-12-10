import { Module } from "@nestjs/common";
import { ComponentsModule } from "../components/components.module";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Page, PagePublication, PageRedirect, PageRevision, PageSeo, PreviewToken, Site } from "../entities";
import { PagesController, SitePreviewController } from "./pages.controller";
import { PageContentService } from "./page-content.service";
import { PagesService } from "./pages.service";
import { PagesScheduler } from "./pages.scheduler";

@Module({
  imports: [TypeOrmModule.forFeature([Page, PageRevision, PagePublication, PageSeo, PageRedirect, PreviewToken, Site]), ComponentsModule],
  controllers: [PagesController, SitePreviewController],
  providers: [PagesService, PageContentService, PagesScheduler],
  exports: [PagesService, PageContentService],
})
export class PagesModule {}
