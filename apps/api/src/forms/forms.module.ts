import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Form, FormRevision, FormSubmission, Page, PagePublication, SiteDocument } from "../entities";
import { FormsController } from "./forms.controller";
import { FormsService } from "./forms.service";
import { PublicFormsController } from "./public-forms.controller";

@Module({
  imports: [
    TypeOrmModule.forFeature([Form, FormRevision, FormSubmission, Page, PagePublication, SiteDocument]),
  ],
  controllers: [FormsController, PublicFormsController],
  providers: [FormsService],
  exports: [FormsService],
})
export class FormsModule {}