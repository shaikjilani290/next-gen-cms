import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { Site } from "../entities";

const RESERVED = new Set([
  "www", "app", "api", "admin", "dashboard", "mail", "smtp", "ftp", "static", "cdn", "assets", "media",
  "blog", "docs", "help", "status", "billing", "auth", "login", "register", "super", "root", "system",
  "site", "sites", "preview", "support", "sales", "test", "staging", "dev",
]);

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 63);
}

@Injectable()
export class SlugService {
  constructor(@InjectRepository(Site) private readonly sites: Repository<Site>) {}

  async uniqueSiteSlug(desired: string): Promise<string> {
    let base = slugify(desired) || "site";
    if (base.length < 3) base = `${base}-site`;
    if (RESERVED.has(base)) base = `${base}-site`;
    let candidate = base;
    let counter = 1;
    while (counter < 1000) {
      const exists = await this.sites
        .createQueryBuilder("site")
        .withDeleted()
        .where("site.slug = :candidate", { candidate })
        .getExists();
      if (!exists) return candidate;
      counter += 1;
      candidate = `${base}-${counter}`.slice(0, 63);
    }
    return `${base.slice(0, 52)}-${Date.now().toString(36)}`;
  }

  static isReserved(slug: string): boolean {
    return RESERVED.has(slug);
  }
}

