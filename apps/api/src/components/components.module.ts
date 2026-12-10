import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Page, PagePublication, ReusableComponent, ReusableComponentRevision, SiteDocument } from "../entities";
import { ComponentsController } from "./components.controller";
import { ComponentsService } from "./components.service";

@Module({
  imports: [
    TypeOrmModule.forFeature([ReusableComponent, ReusableComponentRevision, Page, PagePublication, SiteDocument]),
  ],
  controllers: [ComponentsController],
  providers: [ComponentsService],
  exports: [ComponentsService],
})
export class ComponentsModule {}