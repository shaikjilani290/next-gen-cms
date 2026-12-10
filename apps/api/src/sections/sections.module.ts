import { Module } from "@nestjs/common";
import { SectionCatalog } from "./section-catalog";
import { SectionsController } from "./sections.controller";

@Module({
  controllers: [SectionsController],
  providers: [SectionCatalog],
  exports: [SectionCatalog],
})
export class SectionsModule {}