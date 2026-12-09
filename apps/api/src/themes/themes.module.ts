import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { GlobalStyles, Page, PageSeo, SiteTheme, Theme, ThemeTemplate, ThemeVersion } from "../entities";
import { ThemeCatalog } from "./theme-catalog";
import { SiteThemeController, ThemeGalleryController } from "./themes.controller";
import { ThemesService } from "./themes.service";

@Module({
  imports: [TypeOrmModule.forFeature([Theme, ThemeVersion, ThemeTemplate, SiteTheme, GlobalStyles, Page, PageSeo])],
  controllers: [ThemeGalleryController, SiteThemeController],
  providers: [ThemeCatalog, ThemesService],
  exports: [ThemesService, ThemeCatalog],
})
export class ThemesModule {}
