import { IsIn, IsInt, IsOptional, IsString, Max, Min, MaxLength, MinLength } from "class-validator";
import { Type } from "class-transformer";

export class CreateSiteDto {
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(63)
  slug?: string;
}

export class UpdateSiteDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @IsOptional()
  @IsIn(["public", "private", "demo"])
  visibility?: "public" | "private" | "demo";
}

export class ListSitesQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize: number = 20;

  @IsOptional()
  @IsIn(["draft", "live", "suspended", "archived"])
  status?: "draft" | "live" | "suspended" | "archived";

  @IsOptional()
  @IsString()
  @MaxLength(160)
  search?: string;
}

export class AddDomainDto {
  @IsString()
  @MaxLength(253)
  hostname!: string;

  @IsOptional()
  @IsIn(["pending", "verifying", "verified", "failed", "redirect"])
  status?: "pending" | "verifying" | "verified" | "failed" | "redirect";

  @IsOptional()
  isPrimary?: boolean;
}

export class UpdateDomainDto {
  @IsOptional()
  @IsIn(["pending", "verifying", "verified", "failed", "redirect"])
  status?: "pending" | "verifying" | "verified" | "failed" | "redirect";

  @IsOptional()
  isPrimary?: boolean;

  @IsOptional()
  redirectToPrimary?: boolean;
}
