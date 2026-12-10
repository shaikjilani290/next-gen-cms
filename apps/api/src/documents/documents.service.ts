import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { randomUUID } from "node:crypto";
import { LessThanOrEqual, Repository } from "typeorm";
import { blockRegistry } from "@yourcms/block-registry";
import { baseTokens, mergeTokens, type DesignTokenSet } from "@yourcms/design-tokens";
import { designTokenSetSchema } from "@yourcms/theme-engine";
import { validatePageContent } from "@yourcms/validation";
import { CONTENT_SCHEMA_VERSION, type ContentBlock } from "@yourcms/shared-types";
import { AuditService } from "../platform/audit.service";
import { ComponentsService } from "../components/components.service";
import { SiteDocument, SiteDocumentRevision } from "../entities";

export const DOCUMENT_KINDS = ["header", "footer", "styles"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

const MAX_REVISIONS = 100;

export interface DocumentSummary {
  kind: DocumentKind;
  draft: Record<string, unknown> | null;
  published: Record<string, unknown> | null;
  draftVersion: number;
  publishedVersion: number;
  hasUnpublishedChanges: boolean;
  publishedAt: string | null;
  updatedAt: string;
}

/**
 * Versioned shared website documents (global header, global footer, design
 * tokens). Drafts and published payloads are stored side by side with
 * independent version counters, so dashboard edits never change public output
 * until an explicit publish (ADR-018). Every draft save and publish snapshots
 * a bounded revision history, mirroring the page revision model.
 */
@Injectable()
export class SiteDocumentsService {
  constructor(
    @InjectRepository(SiteDocument) private readonly docs: Repository<SiteDocument>,
    @InjectRepository(SiteDocumentRevision) private readonly revisions: Repository<SiteDocumentRevision>,
    private readonly components: ComponentsService,
    private readonly audit: AuditService,
  ) {}

  static isKind(value: string): value is DocumentKind {
    return (DOCUMENT_KINDS as readonly string[]).includes(value);
  }

  async get(siteId: string, kind: DocumentKind): Promise<SiteDocument | null> {
    return this.docs.findOne({ where: { siteId, kind } });
  }

  /** Create the document row on first use; never overwrites an existing one. */
  async ensure(
    siteId: string,
    kind: DocumentKind,
    initial?: { draft?: Record<string, unknown> | null; published?: Record<string, unknown> | null },
  ): Promise<SiteDocument> {
    const existing = await this.get(siteId, kind);
    if (existing) return existing;
    const draft = initial?.draft ?? null;
    const published = initial?.published !== undefined ? initial.published : draft;
    const created = await this.docs.save(
      this.docs.create({
        id: randomUUID(),
        siteId,
        kind,
        draft,
        published,
        draftVersion: draft ? 1 : 0,
        publishedVersion: published ? 1 : 0,
        publishedAt: published ? new Date() : null,
      }),
    );
    // Snapshot the initial (theme default) state so the revision history can
    // always restore the way the document looked right after installation.
    if (draft !== null && draft !== undefined) {
      await this.snapshot(created, draft, "theme", null, "theme defaults");
    }
    return created;
  }

  async summary(siteId: string, kind: DocumentKind): Promise<DocumentSummary | null> {
    const doc = await this.get(siteId, kind);
    if (!doc) return null;
    return {
      kind,
      draft: doc.draft,
      published: doc.published,
      draftVersion: doc.draftVersion,
      publishedVersion: doc.publishedVersion,
      hasUnpublishedChanges: this.hasUnpublishedChanges(doc),
      publishedAt: doc.publishedAt ? doc.publishedAt.toISOString() : null,
      updatedAt: doc.updatedAt.toISOString(),
    };
  }

  hasUnpublishedChanges(doc: SiteDocument): boolean {
    if (doc.draft === null || doc.draft === undefined) return false;
    return JSON.stringify(doc.draft) !== JSON.stringify(doc.published ?? null);
  }

  async saveDraft(
    siteId: string,
    kind: DocumentKind,
    draft: Record<string, unknown> | null,
    actorUserId: string,
    options: { expectedVersion?: number; label?: string; organizationId?: string | null } = {},
  ): Promise<SiteDocument> {
    this.validateDraft(kind, draft);
    const doc = await this.ensure(siteId, kind);
    if (options.expectedVersion !== undefined && options.expectedVersion !== doc.draftVersion) {
      throw new ConflictException({
        code: "VERSION_CONFLICT",
        message: "This document changed since you opened it. Reload to get the latest draft.",
        details: { expected: options.expectedVersion, actual: doc.draftVersion },
      });
    }
    doc.draft = draft;
    doc.draftVersion += 1;
    const saved = await this.docs.save(doc);
    await this.snapshot(saved, draft, "autosave", actorUserId, options.label ?? null, options.organizationId);
    await this.audit.record({
      action: "document.draft_saved",
      actorUserId,
      organizationId: options.organizationId ?? null,
      siteId,
      resourceType: "site_document",
      resourceId: saved.id,
      metadata: { kind, draftVersion: saved.draftVersion },
    });
    return saved;
  }

  async publish(
    siteId: string,
    kind: DocumentKind,
    actorUserId: string,
    options: { expectedVersion?: number; organizationId?: string | null } = {},
  ): Promise<SiteDocument> {
    const doc = await this.ensure(siteId, kind);
    if (doc.draft === null || doc.draft === undefined) {
      throw new BadRequestException({ code: "DOCUMENT_EMPTY", message: `The ${kind} document has no draft to publish` });
    }
    if (kind === "header" || kind === "footer") {
      // Publish-dependency validation (ADR-020): linked component references in
      // slot trees must exist on this site and must not be archived.
      const blocks = (doc.draft as { blocks?: unknown } | null)?.blocks;
      await this.components.assertRefsPublishable(siteId, Array.isArray(blocks) ? blocks : []);
    }
    if (options.expectedVersion !== undefined && options.expectedVersion !== doc.draftVersion) {
      throw new ConflictException({
        code: "VERSION_CONFLICT",
        message: "The draft changed since you opened it. Reload before publishing.",
        details: { expected: options.expectedVersion, actual: doc.draftVersion },
      });
    }
    doc.published = doc.draft;
    doc.publishedVersion += 1;
    doc.publishedAt = new Date();
    const saved = await this.docs.save(doc);
    await this.snapshot(saved, doc.draft, "publish", actorUserId, null, options.organizationId);
    await this.audit.record({
      action: "document.published",
      actorUserId,
      organizationId: options.organizationId ?? null,
      siteId,
      resourceType: "site_document",
      resourceId: saved.id,
      metadata: { kind, publishedVersion: saved.publishedVersion },
    });
    return saved;
  }

  async listRevisions(siteId: string, kind: DocumentKind): Promise<SiteDocumentRevision[]> {
    return this.revisions.find({ where: { siteId, kind }, order: { revisionNumber: "DESC" }, take: MAX_REVISIONS });
  }

  async getRevision(siteId: string, revisionId: string): Promise<SiteDocumentRevision> {
    const found = await this.revisions.findOne({ where: { id: revisionId, siteId } });
    if (!found) throw new NotFoundException({ code: "REVISION_NOT_FOUND", message: "Revision not found" });
    return found;
  }

  /** Restore a revision into the DRAFT (public output only changes after publish). */
  async restoreRevision(
    siteId: string,
    revisionId: string,
    actorUserId: string,
    organizationId?: string | null,
  ): Promise<SiteDocument> {
    const revision = await this.getRevision(siteId, revisionId);
    const doc = await this.ensure(siteId, revision.kind as DocumentKind);
    doc.draft = revision.content;
    doc.draftVersion += 1;
    const saved = await this.docs.save(doc);
    await this.snapshot(saved, revision.content, "restore", actorUserId, `restored #${revision.revisionNumber}`, organizationId);
    await this.audit.record({
      action: "document.revision_restored",
      actorUserId,
      organizationId: organizationId ?? null,
      siteId,
      resourceType: "site_document",
      resourceId: saved.id,
      metadata: { kind: revision.kind, revisionNumber: revision.revisionNumber },
    });
    return saved;
  }

  /** Published blocks for a header/footer document, or null when never published. */
  publishedBlocks(siteId: string, kind: "header" | "footer"): Promise<ContentBlock[] | null> {
    return this.get(siteId, kind).then((doc) => {
      const blocks = (doc?.published as { blocks?: ContentBlock[] } | null)?.blocks;
      return Array.isArray(blocks) ? blocks : null;
    });
  }

  /** Published light token set for the styles document, or null. */
  publishedTokens(siteId: string): Promise<DesignTokenSet | null> {
    return this.get(siteId, "styles").then((doc) => {
      const light = (doc?.published as { light?: DesignTokenSet } | null)?.light;
      return light && typeof light === "object" ? light : null;
    });
  }

  /** publishedVersion per kind — used to build stable public-response ETags. */
  async publishedVersions(siteId: string): Promise<Record<string, number>> {
    const rows = await this.docs.find({ where: { siteId }, select: ["kind", "publishedVersion"] });
    const versions: Record<string, number> = {};
    for (const row of rows) versions[row.kind] = row.publishedVersion;
    return versions;
  }

  /**
   * Apply a payload to BOTH draft and published in one step. Used by theme
   * install/activation, which re-applies the theme's defaults (parity with the
   * legacy behaviour where activation immediately rewrote tokens/overrides).
   */
  async applyThemeDefaults(siteId: string, kind: DocumentKind, payload: Record<string, unknown>): Promise<SiteDocument> {
    const doc = await this.ensure(siteId, kind, { draft: payload, published: payload });
    doc.draft = payload;
    doc.published = payload;
    doc.draftVersion += 1;
    doc.publishedVersion += 1;
    doc.publishedAt = new Date();
    return this.docs.save(doc);
  }

  private validateDraft(kind: DocumentKind, draft: Record<string, unknown> | null): void {
    if (draft === null || draft === undefined) return;
    if (typeof draft !== "object" || Array.isArray(draft)) {
      throw new BadRequestException({ code: "INVALID_DOCUMENT", message: "Document draft must be an object" });
    }
    if (kind === "styles") {
      const light = (draft as { light?: unknown }).light;
      const parsed = designTokenSetSchema.safeParse(light);
      if (!parsed.success) {
        throw new BadRequestException({
          code: "INVALID_TOKENS",
          message: "Design tokens failed validation",
          details: parsed.error.issues.slice(0, 10).map((issue) => ({ path: issue.path.join("."), message: issue.message })),
        });
      }
      return;
    }
    // header/footer: the draft must be a valid block tree ({ blocks: ContentBlock[] }).
    const blocks = (draft as { blocks?: unknown }).blocks;
    if (!Array.isArray(blocks)) {
      throw new BadRequestException({ code: "INVALID_DOCUMENT", message: "Header/footer drafts must contain a blocks array" });
    }
    const envelope = {
      schemaVersion: CONTENT_SCHEMA_VERSION,
      pageId: `document-${kind}`,
      settings: { title: kind, layout: "standard" },
      blocks,
    };
    const result = validatePageContent(envelope, { definitions: blockRegistry.definitions(), allowUnknown: false });
    if (!result.valid) {
      throw new BadRequestException({
        code: "INVALID_CONTENT",
        message: `${kind} content failed validation (${result.errors.length} issue${result.errors.length === 1 ? "" : "s"})`,
        details: { errors: result.errors.slice(0, 25) },
      });
    }
  }

  private async snapshot(
    doc: SiteDocument,
    content: Record<string, unknown> | null,
    changeKind: string,
    actorUserId: string | null,
    label: string | null,
    organizationId?: string | null,
  ): Promise<void> {
    if (content === null || content === undefined) return;
    const latest = await this.revisions.findOne({
      where: { siteId: doc.siteId, kind: doc.kind },
      order: { revisionNumber: "DESC" },
    });
    const revision = await this.revisions.save(
      this.revisions.create({
        id: randomUUID(),
        siteId: doc.siteId,
        kind: doc.kind,
        revisionNumber: (latest?.revisionNumber ?? 0) + 1,
        content,
        label,
        changeKind,
        createdByUserId: actorUserId,
      }),
    );
    // Keep history bounded: newest 100 per (site, kind), same policy as pages.
    const cutoff = revision.revisionNumber - MAX_REVISIONS;
    if (cutoff > 0) {
      const excess = await this.revisions.find({
        where: { siteId: doc.siteId, kind: doc.kind, revisionNumber: LessThanOrEqual(cutoff) },
        select: ["id"],
      });
      if (excess.length > 0) await this.revisions.delete(excess.map((row) => row.id));
    }
    void organizationId;
  }
}

/** Merge a partial token set onto the current draft (or published, or theme base). */
export function mergeStyleTokens(
  current: { light?: DesignTokenSet | null } | null | undefined,
  partial: Partial<DesignTokenSet>,
): { light: DesignTokenSet; dark: DesignTokenSet } {
  const base = current?.light ?? baseTokens;
  const merged = mergeTokens(base, partial);
  return { light: merged, dark: merged };
}