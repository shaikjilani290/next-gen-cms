import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Collection, CollectionEntry, CollectionEntryRevision, CollectionField } from "../entities";
import { CollectionsController } from "./collections.controller";
import { CollectionsService } from "./collections.service";

@Module({
  imports: [
    TypeOrmModule.forFeature([Collection, CollectionField, CollectionEntry, CollectionEntryRevision]),
  ],
  controllers: [CollectionsController],
  providers: [CollectionsService],
  exports: [CollectionsService],
})
export class CollectionsModule {}
