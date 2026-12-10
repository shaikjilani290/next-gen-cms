import { BadRequestException, Injectable } from "@nestjs/common";
import { blockRegistry } from "@yourcms/block-registry";
import { validatePageContent, type ValidationResult } from "@yourcms/validation";
import { CONTENT_SCHEMA_VERSION, type ContentBlock, type PageContent } from "@yourcms/shared-types";

/**
 * Owns everything the API does to page JSON: normalisation, validation and
 * the canonical empty document. Validation is the shared pipeline from
 * `@yourcms/validation`, so the API, the builder and the renderer agree on
 * exactly which content is legal.
 */
@Injectable()
export class PageContentService {
  validate(raw: unknown, options: { allowUnknown?: boolean } = {}): ValidationResult {
    return validatePageContent(raw, {
      definitions: blockRegistry.definitions(),
      allowUnknown: options.allowUnknown ?? false,
    });
  }

  /** Throws a 422 with the first issues when content is not publishable. */
  assertValid(raw: unknown, options: { allowUnknown?: boolean } = {}): PageContent {
    const result = this.validate(raw, options);
    if (!result.valid || !result.content) {
      throw new BadRequestException({
        code: "INVALID_CONTENT",
        message: `Page content failed validation (${result.errors.length} issue${result.errors.length === 1 ? "" : "s"})`,
        details: {
          errors: result.errors.slice(0, 25),
          warnings: result.warnings.slice(0, 25),
          stats: result.stats,
        },
      });
    }
    return result.content as unknown as PageContent;
  }

  emptyContent(pageId: string, title: string): PageContent {
    return {
      schemaVersion: CONTENT_SCHEMA_VERSION,
      pageId,
      settings: { title, layout: "standard" },
      blocks: [],
    };
  }

  /**
   * Make incoming content canonical: fill schema defaults, force the owning
   * page id and drop unknown keys. Never mutates the caller payload.
   *
   * Invalid content is REJECTED (400 INVALID_CONTENT) — it must never silently
   * degrade into an empty document, which would destroy the page on save.
   * Only a missing payload (null/undefined) normalises to the empty document.
   */
  normalize(raw: unknown, pageId: string, title: string): PageContent {
    const source = raw ?? this.emptyContent(pageId, title);
    const result = this.validate(source, { allowUnknown: true });
    if (!result.content) {
      throw new BadRequestException({
        code: "INVALID_CONTENT",
        message: `Page content failed validation (${result.errors.length} issue${result.errors.length === 1 ? "" : "s"})`,
        details: {
          errors: result.errors.slice(0, 25),
          warnings: result.warnings.slice(0, 25),
          stats: result.stats,
        },
      });
    }
    const base = result.content as unknown as PageContent;
    const settings = { ...base.settings, title: base.settings?.title || title };
    const blocks = removeOrphanSettings(base.blocks ?? []);
    return {
      schemaVersion: CONTENT_SCHEMA_VERSION,
      pageId,
      settings,
      blocks,
    };
  }

  countBlocks(blocks: ContentBlock[]): number {
    return blocks.reduce((total, block) => total + 1 + this.countBlocks(block.children ?? []), 0);
  }
}

function removeOrphanSettings(blocks: ContentBlock[]): ContentBlock[] {
  return blocks.map((block) => {
    const next: ContentBlock = { ...block };
    if (next.props === undefined || next.props === null) next.props = {};
    if (next.children) next.children = removeOrphanSettings(next.children);
    else delete next.children;
    return next;
  });
}
