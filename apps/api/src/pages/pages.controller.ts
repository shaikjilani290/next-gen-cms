import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { serverEnv } from "@yourcms/config";
import { JwtAuthGuard } from "../auth/auth.guard";
import { PermissionsGuard, RequirePermissions } from "../auth/permissions.guard";
import type { AuthenticatedUser } from "../auth/types";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { paginate } from "../common/pagination";
import { CurrentSite, SiteContext, SiteContextGuard } from "../tenants/site-context.guard";
import { CreatePageDto, CreatePreviewLinkDto, ListPagesQueryDto, PublishPageDto, ReorderPagesDto, RestoreRevisionDto, SchedulePageDto, UpdatePageDto } from "./pages.dto";
import { PagesService, serializePage } from "./pages.service";
import { PageContentService } from "./page-content.service";

@ApiTags("pages")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, SiteContextGuard, PermissionsGuard)
@Controller("sites/:siteId/pages")
export class PagesController {
  constructor(
    private readonly pages: PagesService,
    private readonly content: PageContentService,
  ) {}

  @Get()
  @RequirePermissions("page:read")
  @ApiOperation({ summary: "List pages of a website" })
  async list(@CurrentSite() context: SiteContext, @Query() query: ListPagesQueryDto) {
    const { items, total } = await this.pages.list(context.site.id, query);
    return paginate(items.map(serializePage), total, query.page, query.pageSize);
  }

  @Post()
  @RequirePermissions("page:write")
  @ApiOperation({ summary: "Create a page" })
  async create(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Body() dto: CreatePageDto) {
    const page = await this.pages.create(context.site, dto, user.userId);
    return serializePage(page);
  }

  @Patch("reorder")
  @RequirePermissions("page:write")
  @ApiOperation({ summary: "Reorder pages" })
  async reorder(@CurrentSite() context: SiteContext, @Body() dto: ReorderPagesDto) {
    await this.pages.reorder(context.site.id, dto);
    return { ok: true };
  }

  @Get(":pageId")
  @RequirePermissions("page:read")
  @ApiOperation({ summary: "Read a page with its working draft content" })
  async get(@CurrentSite() context: SiteContext, @Param("pageId") pageId: string) {
    const page = await this.pages.find(context.site.id, pageId);
    return { ...serializePage(page), content: page.content };
  }

  @Patch(":pageId")
  @RequirePermissions("page:write")
  @ApiOperation({ summary: "Update a page (draft autosave)" })
  async update(
    @CurrentSite() context: SiteContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("pageId") pageId: string,
    @Body() dto: UpdatePageDto,
  ) {
    const page = await this.pages.find(context.site.id, pageId);
    const saved = await this.pages.update(context.site, page, dto, user.userId);
    return { ...serializePage(saved), content: saved.content };
  }

  @Delete(":pageId")
  @HttpCode(204)
  @RequirePermissions("page:write")
  @ApiOperation({ summary: "Delete (archive) a page" })
  async remove(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Param("pageId") pageId: string) {
    const page = await this.pages.find(context.site.id, pageId);
    await this.pages.remove(context.site.id, page, user.userId);
  }

  @Post(":pageId/validate")
  @RequirePermissions("page:write")
  @ApiOperation({ summary: "Validate content without saving" })
  async validate(@Body() body: { content?: unknown }) {
    const result = this.content.validate(body?.content, { allowUnknown: false });
    return result;
  }

  @Post(":pageId/publish")
  @RequirePermissions("page:publish")
  @ApiOperation({ summary: "Publish the current draft" })
  async publish(
    @CurrentSite() context: SiteContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("pageId") pageId: string,
    @Body() dto: PublishPageDto,
  ) {
    const page = await this.pages.find(context.site.id, pageId);
    const publication = await this.pages.publish(context.site, page, user.userId, dto);
    return {
      pageId,
      publicationVersion: publication.publicationVersion,
      publishedAt: new Date().toISOString(),
      status: "published",
    };
  }

  @Post(":pageId/unpublish")
  @RequirePermissions("page:publish")
  @ApiOperation({ summary: "Take a page offline" })
  async unpublish(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Param("pageId") pageId: string) {
    const page = await this.pages.find(context.site.id, pageId);
    await this.pages.unpublish(context.site, page, user.userId);
    return { pageId, status: "draft" };
  }

  @Post(":pageId/schedule")
  @RequirePermissions("page:publish")
  @ApiOperation({ summary: "Schedule a publish time" })
  async schedule(
    @CurrentSite() context: SiteContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("pageId") pageId: string,
    @Body() dto: SchedulePageDto,
  ) {
    const page = await this.pages.find(context.site.id, pageId);
    const publication = await this.pages.schedule(context.site, page, user.userId, dto);
    return { pageId, scheduledFor: publication.scheduledFor, publicationVersion: publication.publicationVersion };
  }

  @Get(":pageId/revisions")
  @RequirePermissions("page:read")
  @ApiOperation({ summary: "List revisions" })
  async revisions(@CurrentSite() context: SiteContext, @Param("pageId") pageId: string) {
    const items = await this.pages.listRevisions(context.site.id, pageId);
    return { items: items.map((row) => ({ ...row, content: undefined })) };
  }

  @Get(":pageId/revisions/:revisionId")
  @RequirePermissions("page:read")
  @ApiOperation({ summary: "Read one revision including content" })
  async revision(
    @CurrentSite() context: SiteContext,
    @Param("pageId") pageId: string,
    @Param("revisionId") revisionId: string,
  ) {
    const items = await this.pages.listRevisions(context.site.id, pageId);
    const found = items.find((row) => row.id === revisionId);
    return found ?? null;
  }

  @Post(":pageId/revisions/:revisionId/restore")
  @RequirePermissions("page:write")
  @ApiOperation({ summary: "Restore a revision into the draft" })
  async restore(
    @CurrentSite() context: SiteContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("pageId") pageId: string,
    @Param("revisionId") revisionId: string,
    @Body() dto: RestoreRevisionDto,
  ) {
    const page = await this.pages.find(context.site.id, pageId);
    const saved = await this.pages.restoreRevision(context.site, page, revisionId, user.userId, dto?.label);
    return { ...serializePage(saved), content: saved.content };
  }

  @Get(":pageId/publications")
  @RequirePermissions("page:read")
  @ApiOperation({ summary: "List published snapshots" })
  async publications(@CurrentSite() context: SiteContext, @Param("pageId") pageId: string) {
    const items = await this.pages.listPublications(context.site.id, pageId);
    return { items: items.map((row) => ({ ...row, content: undefined })) };
  }

  @Post(":pageId/preview-link")
  @RequirePermissions("page:read")
  @ApiOperation({ summary: "Create a shareable preview link" })
  async previewLink(
    @CurrentSite() context: SiteContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("pageId") pageId: string,
    @Body() dto: CreatePreviewLinkDto,
  ) {
    await this.pages.find(context.site.id, pageId);
    const link = await this.pages.createPreviewLink(context.site.id, pageId, user.userId, dto ?? {});
    return { ...link, url: `${serverEnv().api.apiUrl.replace(/\/+$/, "")}/preview/${link.token}` };
  }
}

@ApiTags("pages")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, SiteContextGuard, PermissionsGuard)
@Controller("sites/:siteId")
export class SitePreviewController {
  constructor(private readonly pages: PagesService) {}

  @Get("preview-link")
  @RequirePermissions("page:read")
  @ApiOperation({ summary: "Create a site-wide preview link" })
  async sitePreviewLink(
    @CurrentSite() context: SiteContext,
    @CurrentUser() user: AuthenticatedUser,
    @Query("expiresInMinutes") expiresInMinutes?: string,
  ) {
    const minutes = Number(expiresInMinutes);
    const link = await this.pages.createPreviewLink(context.site.id, null, user.userId, {
      expiresInMinutes: Number.isFinite(minutes) && minutes >= 5 && minutes <= 1440 ? minutes : undefined,
    });
    return { ...link, url: `${serverEnv().api.apiUrl.replace(/\/+$/, "")}/preview/${link.token}` };
  }
}
