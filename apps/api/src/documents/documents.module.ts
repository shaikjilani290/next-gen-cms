import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { SiteDocument, SiteDocumentRevision } from "../entities";
import { SiteDocumentsController } from "./documents.controller";
import { SiteDocumentsService } from "./documents.service";

@Module({
  imports: [TypeOrmModule.forFeature([SiteDocument, SiteDocumentRevision])],
  controllers: [SiteDocumentsController],
  providers: [SiteDocumentsService],
  exports: [SiteDocumentsService],
})
export class DocumentsModule {}