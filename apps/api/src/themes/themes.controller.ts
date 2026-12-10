import { Body, Controller, Get, Param, Post, Put, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { IsArray, IsBoolean, IsIn, IsInt, IsObject, IsOptional } from "class-validator";
import type { ContentBlock } from "@yourcms/shared-types";
import { JwtAuthGuard } from "../auth/auth.guard";
import { PermissionsGuard, RequirePermissions } from "../auth/permissions.guard";
import type { AuthenticatedUser } from "../auth/types";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { CurrentSite, SiteContext, SiteContextGuard } from "../tenants/site-context.guard";
import { ThemeCatalog } from "./theme-catalog";
import { ThemesService } from "./themes.service";

class InstallThemeDto {
  @IsOptional()
  @IsBoolean()
  activate?: boolean;
}

class UpdateSlotsDto {
  // Typed `unknown` on purpose, NOT ContentBlock[]: the global ValidationPipe
  // runs class-transformer with enableImplicitConversion, and Array
  // design-type metadata corrupts plain object elements ([block] -> [[]]).
  // Runtime shape is checked by @IsArray() here; the full content contract is
  // enforced by SiteDocumentsService.validateDraft (INVALID_CONTENT 400).
  @IsOptional()
  @IsArray()
  header?: unknown;

  @IsOptional()
  @IsArray()
  footer?: unknown;

  /** Optimistic locking against the stored draft versions (409 on mismatch). */
  @IsOptional()
  @IsInt()
  expectedHeaderVersion?: number;

  @IsOptional()
  @IsInt()
  expectedFooterVersion?: number;
}

class PublishSlotsDto {
  @IsOptional()
  @IsIn(["header", "footer"])
  slot?: "header" | "footer";
}

class ResetSlotsDto {
  @IsOptional()
  @IsIn(["header", "footer"])
  slot?: "header" | "footer";
}

class UpdateStylesDto {
  @IsObject()
  tokens!: Record<string, unknown>;

  @IsOptional()
  @IsInt()
  expectedVersion?: number;
}

class PublishStylesDto {
  @IsOptional()
  @IsInt()
  expectedVersion?: number;
}

@ApiTags("themes")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("themes")
export class ThemeGalleryController {
  constructor(private readonly themes: ThemesService) {}

  @Get()
  @ApiOperation({ summary: "Theme gallery" })
  async gallery() {
    return { items: this.themes.gallery() };
  }

  @Get(":slug")
  @ApiOperation({ summary: "Theme detail with a rendered preview plan" })
  async detail(@Param("slug") slug: string) {
    return this.themes.detail(slug);
  }
}

@ApiTags("themes")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, SiteContextGuard, PermissionsGuard)
@Controller("sites/:siteId/theme")
export class SiteThemeController {
  constructor(private readonly themes: ThemesService) {}

  @Get()
  @RequirePermissions("site:read")
  @ApiOperation({ summary: "Active theme, slots and design tokens" })
  async current(@CurrentSite() context: SiteContext) {
    const { binding, styles, theme } = await this.themes.current(context.site.id);
    return {
      binding,
      theme: theme ? { id: theme.id, slug: theme.slug, name: theme.name, version: theme.latestVersion } : null,
      styles,
    };
  }

  @Post("install/:slug")
  @RequirePermissions("site:manage")
  @ApiOperation({ summary: "Install a theme (creates missing pages, keeps existing content)" })
  async install(
    @CurrentSite() context: SiteContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("slug") slug: string,
    @Body() dto: InstallThemeDto,
  ) {
    return this.themes.install(context.site, slug, user.userId, {
      activate: dto.activate ?? true,
      planSlugs: [context.site.id ? "free" : "free"],
    });
  }

  @Post("reset-slots")
  @RequirePermissions("site:manage")
  @ApiOperation({ summary: "Restore the theme header/footer trees" })
  async resetSlots(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Body() dto: ResetSlotsDto) {
    return this.themes.resetSlots(context.site, user.userId, dto.slot);
  }

  @Put("slots")
  @RequirePermissions("site:manage")
  @ApiOperation({ summary: "Save the header/footer draft trees (publish to go live)" })
  async updateSlots(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateSlotsDto) {
    return this.themes.updateSlots(
      context.site,
      { header: dto.header as ContentBlock[] | undefined, footer: dto.footer as ContentBlock[] | undefined },
      user.userId,
      { header: dto.expectedHeaderVersion, footer: dto.expectedFooterVersion },
    );
  }

  @Post("slots/publish")
  @RequirePermissions("site:manage")
  @ApiOperation({ summary: "Publish the header/footer drafts to the public site" })
  async publishSlots(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Body() dto: PublishSlotsDto) {
    return this.themes.publishSlots(context.site, user.userId, dto.slot);
  }

  @Get("styles")
  @RequirePermissions("site:read")
  @ApiOperation({ summary: "Design tokens for this website (draft + published state)" })
  async styles(@CurrentSite() context: SiteContext) {
    return this.themes.readStyles(context.site.id);
  }

  @Put("styles")
  @RequirePermissions("site:manage")
  @ApiOperation({ summary: "Update the design-token draft (publish to go live)" })
  async updateStyles(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateStylesDto) {
    return this.themes.updateStyles(context.site.id, dto.tokens as never, user.userId, context.site.organizationId, dto.expectedVersion);
  }

  @Post("styles/publish")
  @RequirePermissions("site:manage")
  @ApiOperation({ summary: "Publish the design-token draft to the public site" })
  async publishStyles(@CurrentSite() context: SiteContext, @CurrentUser() user: AuthenticatedUser) {
    return this.themes.publishStyles(context.site, user.userId);
  }
}
