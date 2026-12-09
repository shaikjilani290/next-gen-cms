import { Type } from "class-transformer";
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";

const SLUG_RE = /^\/(?:[a-z0-9](?:[a-z0-9-]{0,60}[a-z0-9])?)(?:\/[a-z0-9](?:[a-z0-9-]{0,60}[a-z0-9])?)*$/i;

export class ListPagesQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  pageSize: number = 50;

  @IsOptional()
  @IsIn(["draft", "in_review", "published", "archived"])
  status?: "draft" | "in_review" | "published" | "archived";

  @IsOptional()
  @IsString()
  @MaxLength(160)
  search?: string;
}

export class CreatePageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(191)
  title!: string;

  @IsOptional()
  @Matches(SLUG_RE, { message: "Slug must look like /about or /blog/first-post" })
  @MaxLength(191)
  slug?: string;

  @IsOptional()
  @IsObject()
  content?: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  isHomepage?: boolean;
}

export class UpdatePageDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(191)
  title?: string;

  @IsOptional()
  @Matches(SLUG_RE, { message: "Slug must look like /about or /blog/first-post" })
  @MaxLength(191)
  slug?: string;

  @IsOptional()
  @IsObject()
  content?: Record<string, unknown>;

  @IsOptional()
  @IsIn(["draft", "in_review"])
  status?: "draft" | "in_review";

  @IsOptional()
  @IsBoolean()
  isHomepage?: boolean;

  /** Optimistic concurrency: the version the editor loaded. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  expectedVersion?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  label?: string;
}

export class PublishPageDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  notes?: string;

  @IsOptional()
  @IsBoolean()
  createRevision?: boolean;
}

export class SchedulePageDto {
  @IsDateString()
  scheduledFor!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  notes?: string;
}

export class RestoreRevisionDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  label?: string;
}

export class CreatePreviewLinkDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(1440)
  expiresInMinutes?: number;
}

export class ReorderPagesDto {
  @ValidateNested({ each: true })
  @Type(() => PageOrderItem)
  items!: PageOrderItem[];
}

export class PageOrderItem {
  @IsString()
  id!: string;

  @Type(() => Number)
  @IsInt()
  sortOrder!: number;
}
