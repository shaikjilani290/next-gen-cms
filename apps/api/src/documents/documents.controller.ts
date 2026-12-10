import { BadRequestException, Body, Controller, Get, Param, Post, Put, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { IsInt, IsObject, IsOptional, IsString, MaxLength } from "class-validator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import type { AuthenticatedUser } from "../auth/types";
import { JwtAuthGuard } from "../auth/auth.guard";
import { PermissionsGuard, RequirePermissions } from "../auth/permissions.guard";
import { CurrentSite, SiteContext, SiteContextGuard } from "../tenants/site-context.guard";
import { SiteDocumentsService, type DocumentKind } from "./documents.service";

class SaveDocumentDto {
  @IsObject()
  draft!: Record<string, unknown> | null;

  @IsOptional()
  @IsInt()
  expectedVersion?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  label?: string;
}

class PublishDocumentDto {
  @IsOptional()
  @IsInt()
  expectedVersion?: number;
}

@ApiTags("documents")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, SiteContextGuard, PermissionsGuard)
@Controller("sites/:siteId/documents")
export class SiteDocumentsController {
  constructor(private readonly documents: SiteDocumentsService) {}

  private kindOr400(kind: string): DocumentKind {
    if (!SiteDocumentsService.isKind(kind)) {
      throw new BadRequestException({
        code: "UNKNOWN_DOCUMENT_KIND",
        message: `Unknown document kind "${kind}"`,
      });
    }
    return kind;
  }

  @Get(":kind")
  @RequirePermissions("site:read")
  @ApiOperation({ summary: "Draft + published state of a shared document" })
  async summary(@CurrentSite() context: SiteContext, @Param("kind") kind: string) {
    return this.documents.summary(context.site.id, this.kindOr400(kind));
  }

  @Put(":kind")
  @RequirePermissions("site:manage")
  @ApiOperation({ summary: "Save the document draft (optimistic locking)" })
  async save(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Param("kind") kind: string, @Body() dto: SaveDocumentDto) {
    const doc = await this.documents.saveDraft(context.site.id, this.kindOr400(kind), dto.draft ?? null, user.userId, {
      expectedVersion: dto.expectedVersion,
      label: dto.label ?? undefined,
      organizationId: context.site.organizationId,
    });
    return this.documents.summary(context.site.id, kind as DocumentKind) ?? { id: doc.id };
  }

  @Post(":kind/publish")
  @RequirePermissions("site:manage")
  @ApiOperation({ summary: "Publish the document draft to the public site" })
  async publish(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Param("kind") kind: string, @Body() dto: PublishDocumentDto) {
    await this.documents.publish(context.site.id, this.kindOr400(kind), user.userId, {
      expectedVersion: dto.expectedVersion,
      organizationId: context.site.organizationId,
    });
    return this.documents.summary(context.site.id, kind as DocumentKind);
  }

  @Get(":kind/revisions")
  @RequirePermissions("site:read")
  @ApiOperation({ summary: "Document revision history (content omitted)" })
  async revisions(@CurrentSite() context: SiteContext, @Param("kind") kind: string) {
    const items = await this.documents.listRevisions(context.site.id, this.kindOr400(kind));
    return { items: items.map((row) => ({ ...row, content: undefined })) };
  }

  @Get(":kind/revisions/:revisionId")
  @RequirePermissions("site:read")
  @ApiOperation({ summary: "One revision including content" })
  async revision(@CurrentSite() context: SiteContext, @Param("kind") kind: string, @Param("revisionId") revisionId: string) {
    this.kindOr400(kind);
    const found = await this.documents.getRevision(context.site.id, revisionId);
    return found ?? null;
  }

  @Post(":kind/revisions/:revisionId/restore")
  @RequirePermissions("site:manage")
  @ApiOperation({ summary: "Restore a revision into the draft (publish to go live)" })
  async restore(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Param("kind") kind: string, @Param("revisionId") revisionId: string) {
    this.kindOr400(kind);
    await this.documents.restoreRevision(context.site.id, revisionId, user.userId, context.site.organizationId);
    return this.documents.summary(context.site.id, kind as DocumentKind);
  }
}