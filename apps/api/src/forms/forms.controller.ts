import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { IsArray, IsInt, IsObject, IsOptional, IsString, MaxLength, MinLength } from "class-validator";
import type { Response } from "express";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import type { AuthenticatedUser } from "../auth/types";
import { JwtAuthGuard } from "../auth/auth.guard";
import { PermissionsGuard, RequirePermissions } from "../auth/permissions.guard";
import { CurrentSite, SiteContext, SiteContextGuard } from "../tenants/site-context.guard";
import { FormsService } from "./forms.service";

class CreateFormDto {
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name!: string;

  // `unknown` + @IsArray() on purpose (ADR-018 pitfall): array-typed DTO
  // props emit design:type Array metadata, which the global ValidationPipe's
  // enableImplicitConversion CORRUPTS. The service validates the real shape.
  @IsOptional()
  @IsArray()
  fields?: unknown;

  @IsOptional()
  @IsObject()
  settings?: unknown;
}

class UpdateFormDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name?: string;

  @IsOptional()
  @IsArray()
  fields?: unknown;

  @IsOptional()
  @IsObject()
  settings?: unknown;

  @IsOptional()
  @IsInt()
  retentionDays?: number;

  @IsOptional()
  @IsInt()
  expectedVersion?: number;
}

class PublishFormDto {
  @IsOptional()
  @IsInt()
  expectedVersion?: number;
}

class SubmissionStatusDto {
  @IsString()
  @MaxLength(16)
  status!: string;
}

class BulkSubmissionsDto {
  @IsArray()
  ids!: unknown[];

  @IsString()
  @MaxLength(16)
  action!: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  status?: string;
}

@ApiTags("forms")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, SiteContextGuard, PermissionsGuard)
@Controller("sites/:siteId/forms")
export class FormsController {
  constructor(private readonly forms: FormsService) {}

  @Get()
  @RequirePermissions("form:read")
  @ApiOperation({ summary: "List forms with lifecycle metadata" })
  async list(
    @CurrentSite() context: SiteContext,
    @Query("search") search?: string,
    @Query("status") status?: string,
    @Query("page") page?: number,
    @Query("pageSize") pageSize?: number,
  ) {
    return this.forms.list(context.site.id, { search, status, page: Number(page) || 1, pageSize: Number(pageSize) || 24 });
  }

  @Post()
  @RequirePermissions("form:write")
  @ApiOperation({ summary: "Create a form draft" })
  async create(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Body() dto: CreateFormDto) {
    const row = await this.forms.create(
      { id: context.site.id, organizationId: context.site.organizationId ?? null },
      { name: dto.name, fields: dto.fields ?? [], settings: dto.settings ?? null },
      user.userId,
    );
    return this.forms.get(context.site.id, row.id);
  }

  // Declared BEFORE ":formId" so the literal route wins.
  @Get("published-map")
  @RequirePermissions("form:read")
  @ApiOperation({ summary: "Render map of published forms (public renderer + builder canvas)" })
  async publishedMap(@CurrentSite() context: SiteContext) {
    return this.forms.renderMap(context.site.id);
  }

  @Get(":formId")
  @RequirePermissions("form:read")
  @ApiOperation({ summary: "Form detail (draft fields + published snapshot + settings)" })
  async detail(@CurrentSite() context: SiteContext, @Param("formId") formId: string) {
    return this.forms.get(context.site.id, formId);
  }

  @Patch(":formId")
  @RequirePermissions("form:write")
  @ApiOperation({ summary: "Update the form draft (optimistic locking)" })
  async update(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Param("formId") formId: string, @Body() dto: UpdateFormDto) {
    const row = await this.forms.update(
      { id: context.site.id, organizationId: context.site.organizationId ?? null },
      formId,
      {
        name: dto.name,
        fields: dto.fields as unknown[] | undefined,
        settings: (dto.settings as Record<string, unknown> | undefined) ?? undefined,
        retentionDays: dto.retentionDays,
        expectedVersion: dto.expectedVersion,
      },
      user.userId,
    );
    return this.forms.get(context.site.id, row.id);
  }

  @Post(":formId/publish")
  @RequirePermissions("page:publish")
  @ApiOperation({ summary: "Publish the form draft (submissions resolve published fields only)" })
  async publish(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Param("formId") formId: string, @Body() dto: PublishFormDto) {
    const row = await this.forms.publish(
      { id: context.site.id, organizationId: context.site.organizationId ?? null },
      formId,
      user.userId,
      dto.expectedVersion,
    );
    return this.forms.get(context.site.id, row.id);
  }

  @Post(":formId/archive")
  @RequirePermissions("form:write")
  @ApiOperation({ summary: "Archive a form (public notice, submissions 404)" })
  async archive(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Param("formId") formId: string) {
    const row = await this.forms.setStatus(
      { id: context.site.id, organizationId: context.site.organizationId ?? null },
      formId,
      "archived",
      user.userId,
    );
    return this.forms.get(context.site.id, row.id);
  }

  @Post(":formId/unarchive")
  @RequirePermissions("form:write")
  @ApiOperation({ summary: "Unarchive a form" })
  async unarchive(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Param("formId") formId: string) {
    const row = await this.forms.setStatus(
      { id: context.site.id, organizationId: context.site.organizationId ?? null },
      formId,
      "draft",
      user.userId,
    );
    return this.forms.get(context.site.id, row.id);
  }

  @Post(":formId/duplicate")
  @RequirePermissions("form:write")
  @ApiOperation({ summary: "Duplicate a form as a new draft" })
  async duplicate(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Param("formId") formId: string) {
    const row = await this.forms.duplicate(
      { id: context.site.id, organizationId: context.site.organizationId ?? null },
      formId,
      user.userId,
    );
    return this.forms.get(context.site.id, row.id);
  }

  @Delete(":formId")
  @RequirePermissions("form:write")
  @ApiOperation({ summary: "Delete a form (409 while referenced or holding submissions)" })
  async remove(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Param("formId") formId: string) {
    await this.forms.remove({ id: context.site.id, organizationId: context.site.organizationId ?? null }, formId, user.userId);
    return { deleted: true };
  }

  @Get(":formId/revisions")
  @RequirePermissions("form:read")
  @ApiOperation({ summary: "Form revision history (content omitted)" })
  async revisions(@CurrentSite() context: SiteContext, @Param("formId") formId: string) {
    return this.forms.listRevisions(context.site.id, formId);
  }

  @Get(":formId/revisions/:revisionId")
  @RequirePermissions("form:read")
  @ApiOperation({ summary: "One revision including content" })
  async revision(@CurrentSite() context: SiteContext, @Param("formId") formId: string, @Param("revisionId") revisionId: string) {
    return this.forms.getRevision(context.site.id, formId, revisionId);
  }

  @Post(":formId/revisions/:revisionId/restore")
  @RequirePermissions("form:write")
  @ApiOperation({ summary: "Restore a revision into the draft (publish to go live)" })
  async restore(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Param("formId") formId: string, @Param("revisionId") revisionId: string) {
    await this.forms.restoreRevision(
      { id: context.site.id, organizationId: context.site.organizationId ?? null },
      formId,
      revisionId,
      user.userId,
    );
    return this.forms.get(context.site.id, formId);
  }

  @Get(":formId/submissions")
  @RequirePermissions("form:read")
  @ApiOperation({ summary: "List submissions (status filter, search, pagination)" })
  async submissions(
    @CurrentSite() context: SiteContext,
    @Param("formId") formId: string,
    @Query("status") status?: string,
    @Query("search") search?: string,
    @Query("page") page?: number,
    @Query("pageSize") pageSize?: number,
  ) {
    return this.forms.listSubmissions(context.site.id, formId, {
      status,
      search,
      page: Number(page) || 1,
      pageSize: Number(pageSize) || 25,
    });
  }

  @Get(":formId/submissions.csv")
  @RequirePermissions("form:read")
  @Header("content-type", "text/csv; charset=utf-8")
  @ApiOperation({ summary: "CSV export (formula-injection guarded)" })
  async submissionsCsv(
    @CurrentSite() context: SiteContext,
    @Param("formId") formId: string,
    @Res({ passthrough: true }) response: Response,
    @Query("status") status?: string,
  ) {
    const csv = await this.forms.exportSubmissionsCsv(context.site.id, formId, status);
    response.setHeader("content-disposition", `attachment; filename="${formId.slice(0, 8)}-submissions.csv"`);
    return csv;
  }

  @Get(":formId/submissions/:submissionId")
  @RequirePermissions("form:read")
  @ApiOperation({ summary: "Submission detail" })
  async submissionDetail(@CurrentSite() context: SiteContext, @Param("formId") formId: string, @Param("submissionId") submissionId: string) {
    return this.forms.getSubmission(context.site.id, formId, submissionId);
  }

  @Patch(":formId/submissions/:submissionId")
  @RequirePermissions("form:write")
  @ApiOperation({ summary: "Update submission status" })
  async submissionStatus(
    @CurrentSite() context: SiteContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("formId") formId: string,
    @Param("submissionId") submissionId: string,
    @Body() dto: SubmissionStatusDto,
  ) {
    return this.forms.updateSubmissionStatus(
      { id: context.site.id, organizationId: context.site.organizationId ?? null },
      formId,
      submissionId,
      dto.status,
      user.userId,
    );
  }

  @Post(":formId/submissions/bulk")
  @RequirePermissions("form:write")
  @ApiOperation({ summary: "Bulk status update or delete" })
  async bulk(
    @CurrentSite() context: SiteContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("formId") formId: string,
    @Body() dto: BulkSubmissionsDto,
  ) {
    return this.forms.bulkSubmissions(
      { id: context.site.id, organizationId: context.site.organizationId ?? null },
      formId,
      { ids: dto.ids as string[], action: dto.action, status: dto.status },
      user.userId,
    );
  }

  @Delete(":formId/submissions/:submissionId")
  @RequirePermissions("form:write")
  @ApiOperation({ summary: "Delete one submission" })
  async submissionDelete(
    @CurrentSite() context: SiteContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("formId") formId: string,
    @Param("submissionId") submissionId: string,
  ) {
    await this.forms.deleteSubmission(
      { id: context.site.id, organizationId: context.site.organizationId ?? null },
      formId,
      submissionId,
      user.userId,
    );
    return { deleted: true };
  }
}
