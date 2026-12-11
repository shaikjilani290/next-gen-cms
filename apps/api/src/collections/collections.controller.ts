import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { IsArray, IsBoolean, IsInt, IsObject, IsOptional, IsString, MaxLength, MinLength } from "class-validator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import type { AuthenticatedUser } from "../auth/types";
import { JwtAuthGuard } from "../auth/auth.guard";
import { PermissionsGuard, RequirePermissions } from "../auth/permissions.guard";
import { CurrentSite, SiteContext, SiteContextGuard } from "../tenants/site-context.guard";
import { CollectionsService } from "./collections.service";

class CreateCollectionDto {
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  slug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  // `unknown` + @IsArray()/@IsObject() on purpose (ADR-018 pitfall): typed
  // array/object DTO props emit design-type metadata the global
  // enableImplicitConversion pipe corrupts. The service validates deeply.
  @IsOptional()
  @IsObject()
  settings?: unknown;

  @IsOptional()
  @IsBoolean()
  hasRoutes?: boolean;
}

class UpdateCollectionDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsObject()
  settings?: unknown;

  @IsOptional()
  @IsBoolean()
  hasRoutes?: boolean;

  @IsOptional()
  @IsInt()
  expectedSchemaVersion?: number;
}

class ReplaceFieldsDto {
  @IsArray()
  fields!: unknown;

  @IsOptional()
  @IsInt()
  expectedSchemaVersion?: number;
}

class CreateEntryDto {
  @IsOptional()
  @IsString()
  @MaxLength(191)
  slug?: string;

  @IsOptional()
  @IsObject()
  data?: unknown;

  @IsOptional()
  @IsInt()
  sortOrder?: number;
}

class UpdateEntryDto {
  @IsOptional()
  @IsString()
  @MaxLength(191)
  slug?: string;

  @IsOptional()
  @IsObject()
  data?: unknown;

  @IsOptional()
  @IsInt()
  sortOrder?: number;

  @IsOptional()
  @IsInt()
  expectedVersion?: number;
}

class PublishEntryDto {
  @IsOptional()
  @IsInt()
  expectedVersion?: number;
}

@ApiTags("collections")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, SiteContextGuard, PermissionsGuard)
@Controller("sites/:siteId/collections")
export class CollectionsController {
  constructor(private readonly collections: CollectionsService) {}

  @Get()
  @RequirePermissions("collection:read")
  @ApiOperation({ summary: "List collections with entry counts" })
  async list(@CurrentSite() context: SiteContext, @Query("search") search?: string, @Query("page") page?: number, @Query("pageSize") pageSize?: number) {
    return this.collections.list(context.site.id, { search, page: Number(page) || 1, pageSize: Number(pageSize) || 24 });
  }

  @Post()
  @RequirePermissions("collection:write")
  @ApiOperation({ summary: "Create a collection" })
  async create(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Body() dto: CreateCollectionDto) {
    const row = await this.collections.create(
      { id: context.site.id, organizationId: context.site.organizationId ?? null },
      { name: dto.name, slug: dto.slug, description: dto.description, settings: dto.settings, hasRoutes: dto.hasRoutes },
      user.userId,
    );
    return this.collections.get(context.site.id, row.id);
  }

  // Declared BEFORE ":collectionId" so the literal route wins.
  @Get("render-map")
  @RequirePermissions("collection:read")
  @ApiOperation({ summary: "Render map of collections + published entries (public renderer + builder canvas)" })
  async renderMap(@CurrentSite() context: SiteContext) {
    return this.collections.renderMap(context.site.id);
  }

  @Get(":collectionId")
  @RequirePermissions("collection:read")
  @ApiOperation({ summary: "Collection detail (fields + settings)" })
  async detail(@CurrentSite() context: SiteContext, @Param("collectionId") collectionId: string) {
    return this.collections.get(context.site.id, collectionId);
  }

  @Patch(":collectionId")
  @RequirePermissions("collection:write")
  @ApiOperation({ summary: "Update collection metadata/settings (schema locking)" })
  async update(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Param("collectionId") collectionId: string, @Body() dto: UpdateCollectionDto) {
    const row = await this.collections.update(
      { id: context.site.id, organizationId: context.site.organizationId ?? null },
      collectionId,
      { name: dto.name, description: dto.description, settings: dto.settings, hasRoutes: dto.hasRoutes, expectedSchemaVersion: dto.expectedSchemaVersion },
      user.userId,
    );
    return this.collections.get(context.site.id, row.id);
  }

  @Put(":collectionId/fields")
  @RequirePermissions("collection:write")
  @ApiOperation({ summary: "Replace the collection field schema (optimistic locking)" })
  async replaceFields(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Param("collectionId") collectionId: string, @Body() dto: ReplaceFieldsDto) {
    await this.collections.replaceFields(
      { id: context.site.id, organizationId: context.site.organizationId ?? null },
      collectionId,
      dto.fields,
      dto.expectedSchemaVersion,
      user.userId,
    );
    return this.collections.get(context.site.id, collectionId);
  }

  @Delete(":collectionId")
  @RequirePermissions("collection:write")
  @ApiOperation({ summary: "Delete a collection (cascades fields, entries, revisions)" })
  async remove(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Param("collectionId") collectionId: string) {
    await this.collections.remove({ id: context.site.id, organizationId: context.site.organizationId ?? null }, collectionId, user.userId);
    return { deleted: true };
  }

  @Get(":collectionId/entries")
  @RequirePermissions("collection:read")
  @ApiOperation({ summary: "List entries (status filter, search, pagination)" })
  async listEntries(
    @CurrentSite() context: SiteContext,
    @Param("collectionId") collectionId: string,
    @Query("status") status?: string,
    @Query("search") search?: string,
    @Query("page") page?: number,
    @Query("pageSize") pageSize?: number,
  ) {
    return this.collections.listEntries(context.site.id, collectionId, {
      status,
      search,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 25,
    });
  }

  @Post(":collectionId/entries")
  @RequirePermissions("collection:write")
  @ApiOperation({ summary: "Create a draft entry (data validated against the schema)" })
  async createEntry(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Param("collectionId") collectionId: string, @Body() dto: CreateEntryDto) {
    const row = await this.collections.createEntry(
      { id: context.site.id, organizationId: context.site.organizationId ?? null },
      collectionId,
      { slug: dto.slug, data: dto.data ?? {}, sortOrder: dto.sortOrder },
      user.userId,
    );
    return this.collections.getEntry(context.site.id, collectionId, row.id);
  }

  @Get(":collectionId/entries/:entryId")
  @RequirePermissions("collection:read")
  @ApiOperation({ summary: "Entry detail (draft + published snapshot)" })
  async getEntry(@CurrentSite() context: SiteContext, @Param("collectionId") collectionId: string, @Param("entryId") entryId: string) {
    return this.collections.getEntry(context.site.id, collectionId, entryId);
  }

  @Patch(":collectionId/entries/:entryId")
  @RequirePermissions("collection:write")
  @ApiOperation({ summary: "Update the entry draft (optimistic locking; slug locked once published)" })
  async updateEntry(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Param("collectionId") collectionId: string, @Param("entryId") entryId: string, @Body() dto: UpdateEntryDto) {
    const row = await this.collections.updateEntry(
      { id: context.site.id, organizationId: context.site.organizationId ?? null },
      collectionId,
      entryId,
      { slug: dto.slug, data: dto.data, sortOrder: dto.sortOrder, expectedVersion: dto.expectedVersion },
      user.userId,
    );
    return this.collections.getEntry(context.site.id, collectionId, row.id);
  }

  @Post(":collectionId/entries/:entryId/publish")
  @RequirePermissions("page:publish")
  @ApiOperation({ summary: "Publish the entry draft (public routes resolve published snapshots only)" })
  async publishEntry(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Param("collectionId") collectionId: string, @Param("entryId") entryId: string, @Body() dto: PublishEntryDto) {
    const row = await this.collections.publishEntry(
      { id: context.site.id, organizationId: context.site.organizationId ?? null },
      collectionId,
      entryId,
      dto.expectedVersion,
      user.userId,
    );
    return this.collections.getEntry(context.site.id, collectionId, row.id);
  }

  @Post(":collectionId/entries/:entryId/archive")
  @RequirePermissions("collection:write")
  @ApiOperation({ summary: "Archive an entry (removed from public routes)" })
  async archiveEntry(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Param("collectionId") collectionId: string, @Param("entryId") entryId: string) {
    const row = await this.collections.setEntryStatus(
      { id: context.site.id, organizationId: context.site.organizationId ?? null },
      collectionId,
      entryId,
      "archived",
      user.userId,
    );
    return this.collections.getEntry(context.site.id, collectionId, row.id);
  }

  @Post(":collectionId/entries/:entryId/unarchive")
  @RequirePermissions("collection:write")
  @ApiOperation({ summary: "Unarchive an entry (restores published state when a snapshot exists)" })
  async unarchiveEntry(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Param("collectionId") collectionId: string, @Param("entryId") entryId: string) {
    const row = await this.collections.setEntryStatus(
      { id: context.site.id, organizationId: context.site.organizationId ?? null },
      collectionId,
      entryId,
      "draft",
      user.userId,
    );
    return this.collections.getEntry(context.site.id, collectionId, row.id);
  }

  @Delete(":collectionId/entries/:entryId")
  @RequirePermissions("collection:write")
  @ApiOperation({ summary: "Soft-delete an entry" })
  async deleteEntry(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Param("collectionId") collectionId: string, @Param("entryId") entryId: string) {
    await this.collections.deleteEntry(
      { id: context.site.id, organizationId: context.site.organizationId ?? null },
      collectionId,
      entryId,
      user.userId,
    );
    return { deleted: true };
  }

  @Get(":collectionId/entries/:entryId/revisions")
  @RequirePermissions("collection:read")
  @ApiOperation({ summary: "Entry revision history (content omitted)" })
  async revisions(@CurrentSite() context: SiteContext, @Param("collectionId") collectionId: string, @Param("entryId") entryId: string) {
    return this.collections.listRevisions(context.site.id, collectionId, entryId);
  }

  @Get(":collectionId/entries/:entryId/revisions/:revisionId")
  @RequirePermissions("collection:read")
  @ApiOperation({ summary: "One revision including content" })
  async revision(@CurrentSite() context: SiteContext, @Param("collectionId") collectionId: string, @Param("entryId") entryId: string, @Param("revisionId") revisionId: string) {
    return this.collections.getRevision(context.site.id, collectionId, entryId, revisionId);
  }

  @Post(":collectionId/entries/:entryId/revisions/:revisionId/restore")
  @RequirePermissions("collection:write")
  @ApiOperation({ summary: "Restore a revision into the draft (publish to go live)" })
  async restoreRevision(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Param("collectionId") collectionId: string, @Param("entryId") entryId: string, @Param("revisionId") revisionId: string) {
    await this.collections.restoreRevision(
      { id: context.site.id, organizationId: context.site.organizationId ?? null },
      collectionId,
      entryId,
      revisionId,
      user.userId,
    );
    return this.collections.getEntry(context.site.id, collectionId, entryId);
  }
}
