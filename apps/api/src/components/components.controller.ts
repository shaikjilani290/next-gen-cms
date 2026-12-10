import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { IsArray, IsInt, IsOptional, IsString, MaxLength } from "class-validator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import type { AuthenticatedUser } from "../auth/types";
import { JwtAuthGuard } from "../auth/auth.guard";
import { PermissionsGuard, RequirePermissions } from "../auth/permissions.guard";
import { CurrentSite, SiteContext, SiteContextGuard } from "../tenants/site-context.guard";
import { ComponentsService } from "./components.service";

class CreateComponentDto {
  @IsString()
  @MaxLength(160)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(191)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  // `unknown` + @IsArray() on purpose (ADR-018 pitfall): array-typed DTO
  // properties emit design:type Array metadata, which the global
  // ValidationPipe's enableImplicitConversion CORRUPTS (object elements
  // become []). Service layer validates the real shape.
  @IsOptional()
  @IsArray()
  tags?: unknown;

  @IsArray()
  blocks!: unknown;
}

class UpdateComponentDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(191)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @IsOptional()
  @IsArray()
  tags?: unknown;

  @IsOptional()
  @IsArray()
  blocks?: unknown;

  @IsOptional()
  @IsInt()
  expectedVersion?: number;
}

class PublishComponentDto {
  @IsOptional()
  @IsInt()
  expectedVersion?: number;
}

class ListQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  search?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  status?: string;

  @IsOptional()
  @IsInt()
  page?: number;

  @IsOptional()
  @IsInt()
  pageSize?: number;
}

@ApiTags("components")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, SiteContextGuard, PermissionsGuard)
@Controller("sites/:siteId/components")
export class ComponentsController {
  constructor(private readonly components: ComponentsService) {}

  @Get()
  @RequirePermissions("page:read")
  @ApiOperation({ summary: "List reusable components with usage counts" })
  async list(@CurrentSite() context: SiteContext, @Query() query: ListQueryDto) {
    return this.components.list(context.site.id, {
      search: query.search,
      category: query.category,
      status: query.status,
      page: query.page,
      pageSize: query.pageSize,
    });
  }

  @Post()
  @RequirePermissions("page:write")
  @ApiOperation({ summary: "Create a reusable component (draft)" })
  async create(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Body() dto: CreateComponentDto) {
    const row = await this.components.create(
      { id: context.site.id, organizationId: context.site.organizationId ?? null },
      {
        name: dto.name,
        description: dto.description ?? null,
        category: dto.category ?? "general",
        tags: (dto.tags as string[] | undefined) ?? null,
        blocks: dto.blocks as unknown[],
      },
      user.userId,
    );
    return this.components.get(context.site.id, row.id);
  }

  // Declared BEFORE ":componentId" so the literal route wins.
  @Get("published-map")
  @RequirePermissions("page:read")
  @ApiOperation({ summary: "Published component content map (builder canvas hydration)" })
  async publishedMap(@CurrentSite() context: SiteContext) {
    return this.components.publishedMap(context.site.id);
  }

  @Get(":componentId")
  @RequirePermissions("page:read")
  @ApiOperation({ summary: "Component detail (draft + published + usage)" })
  async detail(@CurrentSite() context: SiteContext, @Param("componentId") componentId: string) {
    return this.components.get(context.site.id, componentId);
  }

  @Patch(":componentId")
  @RequirePermissions("page:write")
  @ApiOperation({ summary: "Update component metadata/draft (optimistic locking)" })
  async update(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Param("componentId") componentId: string, @Body() dto: UpdateComponentDto) {
    const row = await this.components.update(
      { id: context.site.id, organizationId: context.site.organizationId ?? null },
      componentId,
      {
        name: dto.name,
        description: dto.description,
        category: dto.category,
        tags: dto.tags as string[] | undefined,
        blocks: dto.blocks as unknown[] | undefined,
        expectedVersion: dto.expectedVersion,
      },
      user.userId,
    );
    return this.components.get(context.site.id, row.id);
  }

  @Post(":componentId/publish")
  @RequirePermissions("page:publish")
  @ApiOperation({ summary: "Publish the component draft (refs must exist and be live)" })
  async publish(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Param("componentId") componentId: string, @Body() dto: PublishComponentDto) {
    const row = await this.components.publish(
      { id: context.site.id, organizationId: context.site.organizationId ?? null },
      componentId,
      user.userId,
      dto.expectedVersion,
    );
    return this.components.get(context.site.id, row.id);
  }

  @Post(":componentId/archive")
  @RequirePermissions("page:write")
  @ApiOperation({ summary: "Archive a component (public instances fall back safely)" })
  async archive(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Param("componentId") componentId: string) {
    const row = await this.components.setStatus(
      { id: context.site.id, organizationId: context.site.organizationId ?? null },
      componentId,
      "archived",
      user.userId,
    );
    return this.components.get(context.site.id, row.id);
  }

  @Post(":componentId/unarchive")
  @RequirePermissions("page:write")
  @ApiOperation({ summary: "Unarchive a component" })
  async unarchive(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Param("componentId") componentId: string) {
    const row = await this.components.setStatus(
      { id: context.site.id, organizationId: context.site.organizationId ?? null },
      componentId,
      "draft",
      user.userId,
    );
    return this.components.get(context.site.id, row.id);
  }

  @Delete(":componentId")
  @RequirePermissions("page:write")
  @ApiOperation({ summary: "Delete a component (409 while referenced)" })
  async remove(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Param("componentId") componentId: string) {
    await this.components.remove({ id: context.site.id, organizationId: context.site.organizationId ?? null }, componentId, user.userId);
    return { deleted: true };
  }

  @Get(":componentId/usage")
  @RequirePermissions("page:read")
  @ApiOperation({ summary: "Where this component is referenced" })
  async usage(@CurrentSite() context: SiteContext, @Param("componentId") componentId: string) {
    const items = await this.components.usageList(context.site.id, componentId);
    return { items };
  }

  @Get(":componentId/revisions")
  @RequirePermissions("page:read")
  @ApiOperation({ summary: "Component revision history (content omitted)" })
  async revisions(@CurrentSite() context: SiteContext, @Param("componentId") componentId: string) {
    return this.components.listRevisions(context.site.id, componentId);
  }

  @Get(":componentId/revisions/:revisionId")
  @RequirePermissions("page:read")
  @ApiOperation({ summary: "One revision including content" })
  async revision(@CurrentSite() context: SiteContext, @Param("componentId") componentId: string, @Param("revisionId") revisionId: string) {
    return this.components.getRevision(context.site.id, componentId, revisionId);
  }

  @Post(":componentId/revisions/:revisionId/restore")
  @RequirePermissions("page:write")
  @ApiOperation({ summary: "Restore a revision into the draft (publish to go live)" })
  async restore(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Param("componentId") componentId: string, @Param("revisionId") revisionId: string) {
    await this.components.restoreRevision(
      { id: context.site.id, organizationId: context.site.organizationId ?? null },
      componentId,
      revisionId,
      user.userId,
    );
    return this.components.get(context.site.id, componentId);
  }
}