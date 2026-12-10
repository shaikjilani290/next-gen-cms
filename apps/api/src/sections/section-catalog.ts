import { Injectable, Logger, NotFoundException, OnModuleInit } from "@nestjs/common";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { blockRegistry } from "@yourcms/block-registry";
import { validatePageContent } from "@yourcms/validation";
import { CONTENT_SCHEMA_VERSION, type ContentBlock } from "@yourcms/shared-types";

export interface SectionSummary {
  id: string;
  name: string;
  category: string;
  description: string;
  tags: string[];
  blockCount: number;
}

export interface SectionDetail extends SectionSummary {
  blocks: ContentBlock[];
}

interface LoadedSection {
  id: string;
  name: string;
  category: string;
  description: string;
  tags: string[];
  blocks: ContentBlock[];
}

const ID_PATTERN = /^[a-z0-9][a-z0-9-]{2,63}$/;

/**
 * Reads the bundled `sections/` catalog once at boot — pre-designed, editable
 * block trees the builder inserts as independent copies (starting points, not
 * linked components). Sections are pure JSON: loading executes no code. A
 * broken section file is reported and skipped, never fatal (same policy as
 * ThemeCatalog). Every section's blocks pass the STRICT canonical content
 * pipeline at load, so the catalog can never serve invalid JSON.
 */
@Injectable()
export class SectionCatalog implements OnModuleInit {
  private readonly logger = new Logger(SectionCatalog.name);
  private sections: LoadedSection[] = [];
  private issues: { id: string; errors: string[] }[] = [];

  async onModuleInit(): Promise<void> {
    this.reload();
  }

  reload(): void {
    const root = this.rootDir();
    const loaded: LoadedSection[] = [];
    const issues: { id: string; errors: string[] }[] = [];
    if (existsSync(root)) {
      for (const category of readdirSync(root).sort()) {
        const categoryDir = resolve(root, category);
        if (!statSync(categoryDir).isDirectory()) continue;
        for (const file of readdirSync(categoryDir).sort()) {
          if (!file.endsWith(".json")) continue;
          const id = file.replace(/\.json$/, "");
          try {
            const raw = JSON.parse(readFileSync(resolve(categoryDir, file), "utf8")) as Record<string, unknown>;
            const errors = this.validate(raw, id, category);
            if (errors.length > 0) {
              issues.push({ id, errors });
              continue;
            }
            loaded.push({
              id: String(raw.id),
              name: String(raw.name),
              category,
              description: String(raw.description ?? ""),
              tags: Array.isArray(raw.tags) ? (raw.tags as unknown[]).map(String) : [],
              blocks: raw.blocks as ContentBlock[],
            });
          } catch (error) {
            issues.push({ id, errors: [String((error as Error)?.message ?? error)] });
          }
        }
      }
    }
    loaded.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
    this.sections = loaded;
    this.issues = issues;
    this.logger.log(`Loaded ${loaded.length} bundled section(s) from ${root}${issues.length ? ` (${issues.length} skipped)` : ""}`);
    for (const issue of issues) {
      this.logger.warn(`Section ${issue.id} skipped: ${issue.errors.slice(0, 3).join("; ")}`);
    }
  }

  private validate(raw: Record<string, unknown>, expectedId: string, category: string): string[] {
    const errors: string[] = [];
    const id = typeof raw.id === "string" ? raw.id : "";
    if (id !== expectedId || !ID_PATTERN.test(id)) errors.push(`id "${id}" does not match file/directory naming`);
    const name = typeof raw.name === "string" ? raw.name : "";
    if (name.length < 2 || name.length > 160) errors.push("name must be 2-160 characters");
    if (typeof raw.description !== "string" || raw.description.length > 320) errors.push("description must be a string <= 320 chars");
    if (!Array.isArray(raw.tags) || raw.tags.length > 12 || raw.tags.some((tag) => typeof tag !== "string" || tag.length > 30)) {
      errors.push("tags must be an array of <= 12 strings (<= 30 chars)");
    }
    if (!Array.isArray(raw.blocks) || raw.blocks.length === 0) errors.push("blocks must be a non-empty array");
    if (errors.length > 0) return errors;
    // Strict canonical content validation — the same pipeline page saves use.
    const result = validatePageContent(
      {
        schemaVersion: CONTENT_SCHEMA_VERSION,
        pageId: `section-${id}`.slice(0, 64),
        settings: { title: name, layout: "standard" },
        blocks: raw.blocks,
      },
      { definitions: blockRegistry.definitions(), allowUnknown: false },
    );
    if (!result.valid) {
      errors.push(...result.errors.slice(0, 5).map((error) => `${error.path}: ${error.message}`));
    }
    void category;
    return errors;
  }

  /** Search upward for a sections folder so dev, build and tests all agree. */
  private rootDir(): string {
    let dir = resolve(process.cwd());
    for (let depth = 0; depth < 6; depth += 1) {
      const candidate = resolve(dir, "sections");
      if (existsSync(candidate)) return candidate;
      const parent = resolve(dir, "..");
      if (parent === dir) break;
      dir = parent;
    }
    return resolve(process.cwd(), "sections");
  }

  all(): SectionSummary[] {
    return this.sections.map(({ blocks, ...summary }) => ({ ...summary, blockCount: blocks.length }));
  }

  categories(): string[] {
    return [...new Set(this.sections.map((section) => section.category))].sort();
  }

  get(sectionId: string): SectionDetail {
    const found = this.sections.find((section) => section.id === sectionId);
    if (!found) throw new NotFoundException({ code: "SECTION_NOT_FOUND", message: `Section "${sectionId}" not found` });
    const { blocks, ...summary } = found;
    return { ...summary, blockCount: blocks.length, blocks };
  }

  issuesList(): { id: string; errors: string[] }[] {
    return this.issues;
  }
}