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
  Req,
  Res,
  StreamableFile,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";
import { JwtAuthGuard } from "../auth/auth.guard";
import { PermissionsGuard, RequirePermissions } from "../auth/permissions.guard";
import type { AuthenticatedUser } from "../auth/types";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { paginate } from "../common/pagination";
import { CurrentSite, SiteContext, SiteContextGuard } from "../tenants/site-context.guard";
import { StorageService } from "../storage/storage.service";
import { MediaService } from "./media.service";
import { parseSingleUpload } from "./media.upload";

class ListMediaQueryDto {
  @IsOptional()
  @IsString()
  folderId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  search?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize: number = 30;
}

class UpdateMediaDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  altText?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  title?: string;

  @IsOptional()
  @IsString()
  folderId?: string;
}

class CreateFolderDto {
  @IsString()
  @MaxLength(191)
  name!: string;

  @IsOptional()
  @IsString()
  parentId?: string;
}

@ApiTags("media")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, SiteContextGuard, PermissionsGuard)
@Controller("sites/:siteId/media")
export class MediaController {
  constructor(
    private readonly media: MediaService,
    private readonly storage: StorageService,
  ) {}

  @Get()
  @RequirePermissions("media:read")
  @ApiOperation({ summary: "List media files" })
  async list(@CurrentSite() context: SiteContext, @Query() query: ListMediaQueryDto) {
    const folderId = query.folderId === "root" ? null : query.folderId;
    const { items, total } = await this.media.list(context.site.id, {
      folderId,
      search: query.search,
      page: query.page,
      pageSize: query.pageSize,
    });
    const usage = await this.media.usage(context.site.id);
    return { ...paginate(items, total, query.page, query.pageSize), usage };
  }

  @Get("usage")
  @RequirePermissions("media:read")
  @ApiOperation({ summary: "Media quota usage" })
  async usage(@CurrentSite() context: SiteContext) {
    return this.media.usage(context.site.id);
  }

  @Post("upload")
  @RequirePermissions("media:write")
  @ApiOperation({ summary: "Upload a file (multipart/form-data)" })
  async upload(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Req() request: any) {
    const parsed = await parseSingleUpload(request, 25 * 1024 * 1024);
    const { file, url } = await this.media.upload(context.site.id, user.userId, {
      fileName: parsed.fileName,
      mimeType: parsed.mimeType,
      body: parsed.body,
      folderId: parsed.fields.folderId || null,
      altText: parsed.fields.altText || null,
      title: parsed.fields.title || null,
    });
    return { id: file.id, url, mimeType: file.mimeType, sizeBytes: Number(file.sizeBytes), width: file.width, height: file.height };
  }

  @Patch(":fileId")
  @RequirePermissions("media:write")
  @ApiOperation({ summary: "Update alt text, title or folder" })
  async update(@CurrentSite() context: SiteContext, @Param("fileId") fileId: string, @Body() dto: UpdateMediaDto) {
    const { file, url } = await this.media.update(context.site.id, fileId, dto);
    return { id: file.id, url, altText: file.altText, title: file.title, folderId: file.folderId };
  }

  @Delete(":fileId")
  @HttpCode(204)
  @RequirePermissions("media:write")
  @ApiOperation({ summary: "Delete a file and its stored object" })
  async remove(@CurrentSite() context: SiteContext, @Param("fileId") fileId: string) {
    await this.media.remove(context.site.id, fileId);
  }

  @Get(":fileId/raw")
  @RequirePermissions("media:read")
  @ApiOperation({ summary: "Serve the stored file through the API storage driver" })
  async raw(@CurrentSite() context: SiteContext, @Param("fileId") fileId: string, @Res({ passthrough: true }) response: Response) {
    const file = await this.media.find(context.site.id, fileId);
    const body = await this.storage.current.get(file.storageKey);
    response.setHeader("content-type", file.mimeType);
    response.setHeader("cache-control", "private, max-age=3600");
    return new StreamableFile(body);
  }

  @Get("folders")
  @RequirePermissions("media:read")
  @ApiOperation({ summary: "List folders" })
  async folders(@CurrentSite() context: SiteContext) {
    return { items: await this.media.listFolders(context.site.id) };
  }

  @Post("folders")
  @RequirePermissions("media:write")
  @ApiOperation({ summary: "Create a folder" })
  async createFolder(@CurrentSite() context: SiteContext, @Body() dto: CreateFolderDto) {
    return this.media.createFolder(context.site.id, dto.name, dto.parentId ?? null);
  }

  @Delete("folders/:folderId")
  @HttpCode(204)
  @RequirePermissions("media:write")
  @ApiOperation({ summary: "Delete a folder (its files move to the root)" })
  async deleteFolder(@CurrentSite() context: SiteContext, @Param("folderId") folderId: string) {
    await this.media.deleteFolder(context.site.id, folderId);
  }
}
