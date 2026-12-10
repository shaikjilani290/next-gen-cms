import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { SiteDocument, SiteDocumentRevision } from "../entities";
import { ComponentsModule } from "../components/components.module";
import { SiteDocumentsController } from "./documents.controller";
import { SiteDocumentsService } from "./documents.service";

@Module({
  imports: [TypeOrmModule.forFeature([SiteDocument, SiteDocumentRevision]), ComponentsModule],
  controllers: [SiteDocumentsController],
  providers: [SiteDocumentsService],
  exports: [SiteDocumentsService],
})
export class DocumentsModule {}