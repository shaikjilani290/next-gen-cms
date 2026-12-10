import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { randomUUID } from "node:crypto";
import { In, IsNull, LessThanOrEqual, Repository } from "typeorm";
import { blockRegistry } from "@yourcms/block-registry";
import { validatePageContent } from "@yourcms/validation";
import { CONTENT_SCHEMA_VERSION, type ContentBlock } from "@yourcms/shared-types";
import { AuditService } from "../platform/audit.service";
import { Page, PagePublication, ReusableComponent, ReusableComponentRevision, SiteDocument } from "../entities";

export const COMPONENT_STATUSES = ["draft", "published", "archived"] as const;
export type ComponentStatus = (typeof COMPONENT_STATUSES)[number];

const MAX_REVISIONS = 100;
/** Hard cap on nested component expansion depth (cycles are also caught by the visited set). */
const MAX_COMPONENT_DEPTH = 6;

export interface ComponentUsageEntry {
  type: "page" | "document" | "component";
  id: string;
  name: string;
  scope: "draft" | "published";
  detail?: string;
}

export interface HydrateResult {
  blocks: ContentBlock[];
  /** publishedVersions of every component resolved into this tree (for ETags). */
  componentVersions: number[];
}

export interface CreateComponentInput {
  name: string;
  description?: string | null;
  category?: string;
  tags?: string[] | null;
  blocks: unknown[];
}

export interface UpdateComponentInput {
  name?: string;
  description?: string | null;
  category?: string;
  tags?: string[] | null;
  blocks?: unknown[];
  expectedVersion?: number;
}

/**
 * Reusable components: site-owned block trees with ADR-018 draft/published
 * versioning, bounded revisions, usage tracking and cycle-safe hydration.
 *
 * Version semantics (ADR-020): linked `component-ref` instances ALWAYS resolve
 * the component's latest PUBLISHED content (follow-latest). Unresolved or
 * archived references fall back safely — public output drops them, the builder
 * canvas and tokened previews show an actionable warning. Tokened draft
 * previews may resolve DRAFT component content (WYSIWYG); public output never
 * does.
 */
@Injectable()
export class ComponentsService {
  constructor(
    @InjectRepository(ReusableComponent) private readonly components: Repository<ReusableComponent>,
    @InjectRepository(ReusableComponentRevision) private readonly revisions: Repository<ReusableComponentRevision>,
    @InjectRepository(Page) private readonly pages: Repository<Page>,
    @InjectRepository(PagePublication) private readonly publications: Repository<PagePublication>,
    @InjectRepository(SiteDocument) private readonly docs: Repository<SiteDocument>,
    private readonly audit: AuditService,
  ) {}

  /* ------------------------------------------------------------ validation */

  /** Collect every componentId referenced by a block tree. */
  collectRefs(blocks: unknown): string[] {
    const refs: string[] = [];
    const walk = (list: unknown): void => {
      if (!Array.isArray(list)) return;
      for (const block of list as ContentBlock[]) {
        if (!block || typeof block !== "object") continue;
        if (block.type === "component-ref") {
          const cid = (block.props as { componentId?: unknown } | undefined)?.componentId;
          if (typeof cid === "string" && cid.trim()) refs.push(cid.trim());
        }
        if (block.children) walk(block.children);
      }
    };
    walk(blocks);
    return [...new Set(refs)];
  }

  /**
   * Strict content validation + reference existence + cycle detection for a
   * component payload. `selfId` is null on create (a new component cannot be
   * part of a cycle yet); on update/publish cycles through the component graph
   * are rejected.
   */
  async validatePayload(siteId: string, blocks: unknown, selfId: string | null, options: { requireLiveRefs?: boolean } = {}): Promise<void> {
    if (!Array.isArray(blocks)) {
      throw new BadRequestException({ code: "INVALID_COMPONENT_BLOCKS", message: "Component blocks must be an array" });
    }
    const envelope = {
      schemaVersion: CONTENT_SCHEMA_VERSION,
      pageId: `component-${selfId ?? "new"}`.slice(0, 64),
      settings: { title: "component", layout: "standard" },
      blocks,
    };
    const result = validatePageContent(envelope, { definitions: blockRegistry.definitions(), allowUnknown: false });
    if (!result.valid) {
      throw new BadRequestException({
        code: "INVALID_CONTENT",
        message: `Component content failed validation (${result.errors.length} issue${result.errors.length === 1 ? "" : "s"})`,
        details: { errors: result.errors.slice(0, 25) },
      });
    }

    const refs = this.collectRefs(blocks);
    if (refs.length === 0) return;

    const existing = await this.components.find({ where: { siteId, id: In(refs) }, select: ["id", "status", "blocks", "name"] });
    const byId = new Map(existing.map((row) => [row.id, row]));
    const missing = refs.filter((ref) => !byId.has(ref));
    if (missing.length > 0) {
      throw new BadRequestException({
        code: "COMPONENT_REF_UNKNOWN",
        message: `Component references not found on this site: ${missing.join(", ")}`,
      });
    }
    if (options.requireLiveRefs) {
      const archived = refs.filter((ref) => byId.get(ref)?.status === "archived");
      if (archived.length > 0) {
        throw new BadRequestException({
          code: "COMPONENT_REF_ARCHIVED",
          message: `Cannot publish while referencing archived components: ${archived.join(", ")}`,
        });
      }
    }

    // Cycle detection: can any reference chain reach this component again?
    const all = await this.components.find({ where: { siteId }, select: ["id", "blocks"] });
    const graph = new Map<string, string[]>();
    for (const row of all) graph.set(row.id, this.collectRefs(row.blocks));
    if (selfId) graph.set(selfId, refs);
    if (this.reaches(refs, selfId ?? "", graph)) {
      throw new BadRequestException({
        code: "COMPONENT_CYCLE",
        message: "Components may not reference each other in a cycle",
      });
    }
  }

  private reaches(startIds: string[], target: string, graph: Map<string, string[]>): boolean {
    if (!target) return false;
    const seen = new Set<string>();
    const stack = [...startIds];
    while (stack.length > 0) {
      const node = stack.pop() as string;
      if (node === target) return true;
      if (seen.has(node)) continue;
      seen.add(node);
      for (const edge of graph.get(node) ?? []) stack.push(edge);
    }
    return false;
  }

  /** Publish-gate helper used by page/slot publishing too. */
  async assertRefsPublishable(siteId: string, blocks: unknown): Promise<void> {
    const refs = this.collectRefs(blocks);
    if (refs.length === 0) return;
    await this.validatePayloadRefsOnly(siteId, refs);
  }

  private async validatePayloadRefsOnly(siteId: string, refs: string[]): Promise<void> {
    const existing = await this.components.find({ where: { siteId, id: In(refs) }, select: ["id", "status"] });
    const byId = new Map(existing.map((row) => [row.id, row.status]));
    const missing = refs.filter((ref) => !byId.has(ref));
    if (missing.length > 0) {
      throw new BadRequestException({ code: "COMPONENT_REF_UNKNOWN", message: `Unknown component references: ${missing.join(", ")}` });
    }
    const archived = refs.filter((ref) => byId.get(ref) === "archived");
    if (archived.length > 0) {
      throw new BadRequestException({ code: "COMPONENT_REF_ARCHIVED", message: `Archived component references: ${archived.join(", ")}` });
    }
  }

  /* ----------------------------------------------------------------- CRUD */

  private async findOrThrow(siteId: string, componentId: string): Promise<ReusableComponent> {
    const found = await this.components.findOne({ where: { id: componentId, siteId } });
    if (!found) throw new NotFoundException({ code: "COMPONENT_NOT_FOUND", message: "Component not found" });
    return found;
  }

  async list(
    siteId: string,
    query: { search?: string; category?: string; status?: string; page?: number; pageSize?: number } = {},
  ) {
    const usage = await this.usageMap(siteId);
    const qb = this.components.createQueryBuilder("c").where("c.siteId = :siteId", { siteId });
    if (query.search?.trim()) {
      const like = `%${query.search.trim().slice(0, 80)}%`;
      qb.andWhere("(c.name LIKE :like OR c.description LIKE :like OR c.category LIKE :like)", { like });
    }
    if (query.category?.trim()) qb.andWhere("c.category = :category", { category: query.category.trim().slice(0, 80) });
    if (query.status && (COMPONENT_STATUSES as readonly string[]).includes(query.status)) {
      qb.andWhere("c.status = :status", { status: query.status });
    }
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 24));
    qb.orderBy("c.updatedAt", "DESC").skip((page - 1) * pageSize).take(pageSize);
    const [rows, total] = await qb.getManyAndCount();
    return {
      items: rows.map((row) => this.toSummary(row, usage)),
      meta: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    };
  }

  private toSummary(row: ReusableComponent, usage?: Map<string, ComponentUsageEntry[]>) {
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      category: row.category,
      tags: row.tags ?? [],
      status: row.status,
      draftVersion: row.draftVersion,
      publishedVersion: row.publishedVersion,
      blockCount: Array.isArray(row.blocks) ? row.blocks.length : 0,
      usageCount: usage?.get(row.id)?.length ?? 0,
      hasUnpublishedChanges: this.hasUnpublishedChanges(row),
      publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private hasUnpublishedChanges(row: ReusableComponent): boolean {
    if (row.status !== "published") return false;
    return JSON.stringify(row.blocks ?? null) !== JSON.stringify(row.publishedBlocks ?? null);
  }

  async get(siteId: string, componentId: string) {
    const row = await this.findOrThrow(siteId, componentId);
    const usage = await this.usageMap(siteId);
    return {
      ...this.toSummary(row, usage),
      blocks: row.blocks,
      publishedBlocks: row.publishedBlocks,
      usage: usage.get(row.id) ?? [],
    };
  }

  async create(
    site: { id: string; organizationId: string | null },
    input: CreateComponentInput,
    actorUserId: string,
  ): Promise<ReusableComponent> {
    const name = String(input.name ?? "").trim();
    if (name.length < 2 || name.length > 160) {
      throw new BadRequestException({ code: "INVALID_COMPONENT_NAME", message: "Component name must be 2-160 characters" });
    }
    await this.validatePayload(site.id, input.blocks, null);
    const row = await this.components.save(
      this.components.create({
        id: randomUUID(),
        siteId: site.id,
        name,
        description: input.description?.trim() || null,
        category: (input.category?.trim() || "general").slice(0, 80),
        tags: this.normalizeTags(input.tags),
        blocks: input.blocks,
        publishedBlocks: null,
        status: "draft",
        draftVersion: 1,
        publishedVersion: 0,
        publishedAt: null,
        createdByUserId: actorUserId,
        updatedByUserId: actorUserId,
      }),
    );
    await this.snapshot(row, "create", actorUserId, null);
    await this.audit.record({
      action: "component.created",
      actorUserId,
      organizationId: site.organizationId,
      siteId: site.id,
      resourceType: "reusable_component",
      resourceId: row.id,
      metadata: { name: row.name, blocks: this.collectRefs(input.blocks).length },
    });
    return row;
  }

  private normalizeTags(tags: string[] | null | undefined): string[] | null {
    if (!Array.isArray(tags)) return null;
    const clean = tags.map((tag) => String(tag).trim().slice(0, 30)).filter(Boolean).slice(0, 12);
    return clean.length > 0 ? clean : null;
  }

  async update(
    site: { id: string; organizationId: string | null },
    componentId: string,
    input: UpdateComponentInput,
    actorUserId: string,
  ): Promise<ReusableComponent> {
    const row = await this.findOrThrow(site.id, componentId);
    if (input.expectedVersion !== undefined && input.expectedVersion !== row.draftVersion) {
      throw new ConflictException({
        code: "VERSION_CONFLICT",
        message: "This component changed since you opened it. Reload to get the latest draft.",
        details: { expected: input.expectedVersion, actual: row.draftVersion },
      });
    }
    if (input.blocks !== undefined) {
      await this.validatePayload(site.id, input.blocks, row.id);
      row.blocks = input.blocks;
    }
    if (input.name !== undefined) {
      const name = String(input.name).trim();
      if (name.length < 2 || name.length > 160) {
        throw new BadRequestException({ code: "INVALID_COMPONENT_NAME", message: "Component name must be 2-160 characters" });
      }
      row.name = name;
    }
    if (input.description !== undefined) row.description = input.description?.trim() || null;
    if (input.category !== undefined) row.category = (input.category?.trim() || "general").slice(0, 80);
    if (input.tags !== undefined) row.tags = this.normalizeTags(input.tags);
    row.draftVersion += 1;
    row.updatedByUserId = actorUserId;
    const saved = await this.components.save(row);
    if (input.blocks !== undefined) await this.snapshot(saved, "update", actorUserId, null);
    await this.audit.record({
      action: "component.updated",
      actorUserId,
      organizationId: site.organizationId,
      siteId: site.id,
      resourceType: "reusable_component",
      resourceId: saved.id,
      metadata: { draftVersion: saved.draftVersion, blocksChanged: input.blocks !== undefined },
    });
    return saved;
  }

  async publish(
    site: { id: string; organizationId: string | null },
    componentId: string,
    actorUserId: string,
    expectedVersion?: number,
  ): Promise<ReusableComponent> {
    const row = await this.findOrThrow(site.id, componentId);
    if (row.status === "archived") {
      throw new BadRequestException({ code: "COMPONENT_ARCHIVED", message: "Unarchive the component before publishing" });
    }
    if (expectedVersion !== undefined && expectedVersion !== row.draftVersion) {
      throw new ConflictException({
        code: "VERSION_CONFLICT",
        message: "The draft changed since you opened it. Reload before publishing.",
        details: { expected: expectedVersion, actual: row.draftVersion },
      });
    }
    // Publish-dependency validation: every reference must exist and be live.
    await this.validatePayloadRefsOnly(site.id, this.collectRefs(row.blocks));
    row.publishedBlocks = row.blocks;
    row.publishedVersion += 1;
    row.publishedAt = new Date();
    row.status = "published";
    row.updatedByUserId = actorUserId;
    const saved = await this.components.save(row);
    await this.snapshot(saved, "publish", actorUserId, null);
    await this.audit.record({
      action: "component.published",
      actorUserId,
      organizationId: site.organizationId,
      siteId: site.id,
      resourceType: "reusable_component",
      resourceId: saved.id,
      metadata: { publishedVersion: saved.publishedVersion },
    });
    return saved;
  }

  async setStatus(
    site: { id: string; organizationId: string | null },
    componentId: string,
    status: "archived" | "draft" | "published",
    actorUserId: string,
  ): Promise<ReusableComponent> {
    const row = await this.findOrThrow(site.id, componentId);
    if (status === "archived" && row.status !== "archived") {
      // Unpublish-safe: archived components stop resolving publicly (fallback).
      row.status = "archived";
    } else if (status === "draft" && row.status === "archived") {
      row.status = row.publishedBlocks ? "published" : "draft";
    } else if (status === "published") {
      return this.publish(site, componentId, actorUserId, row.draftVersion);
    } else {
      throw new BadRequestException({ code: "INVALID_STATUS", message: `Cannot transition to ${status}` });
    }
    row.updatedByUserId = actorUserId;
    const saved = await this.components.save(row);
    await this.audit.record({
      action: `component.${saved.status === "archived" ? "archived" : "unarchived"}`,
      actorUserId,
      organizationId: site.organizationId,
      siteId: site.id,
      resourceType: "reusable_component",
      resourceId: saved.id,
      metadata: { status: saved.status },
    });
    return saved;
  }

  /** Hard delete — refused while any page, document or component references it. */
  async remove(site: { id: string; organizationId: string | null }, componentId: string, actorUserId: string): Promise<void> {
    const row = await this.findOrThrow(site.id, componentId);
    const usage = await this.usageMap(site.id);
    const entries = usage.get(row.id) ?? [];
    if (entries.length > 0) {
      throw new ConflictException({
        code: "COMPONENT_IN_USE",
        message: `Component is used in ${entries.length} place${entries.length === 1 ? "" : "s"} — detach or archive it first`,
        details: { usage: entries.slice(0, 25) },
      });
    }
    const stale = await this.revisions.find({ where: { componentId: row.id }, select: ["id"] });
    if (stale.length > 0) await this.revisions.delete(stale.map((revision) => revision.id));
    await this.components.delete(row.id);
    await this.audit.record({
      action: "component.deleted",
      actorUserId,
      organizationId: site.organizationId,
      siteId: site.id,
      resourceType: "reusable_component",
      resourceId: row.id,
      metadata: { name: row.name },
    });
  }

  /* ----------------------------------------------------------- revisions */

  async listRevisions(siteId: string, componentId: string) {
    await this.findOrThrow(siteId, componentId);
    const rows = await this.revisions.find({
      where: { componentId },
      order: { revisionNumber: "DESC" },
      take: MAX_REVISIONS,
    });
    return { items: rows.map((row) => ({ ...row, content: undefined })) };
  }

  async getRevision(siteId: string, componentId: string, revisionId: string) {
    await this.findOrThrow(siteId, componentId);
    const found = await this.revisions.findOne({ where: { id: revisionId, componentId } });
    if (!found) throw new NotFoundException({ code: "REVISION_NOT_FOUND", message: "Revision not found" });
    return found;
  }

  async restoreRevision(
    site: { id: string; organizationId: string | null },
    componentId: string,
    revisionId: string,
    actorUserId: string,
  ): Promise<ReusableComponent> {
    const revision = await this.getRevision(site.id, componentId, revisionId);
    const row = await this.findOrThrow(site.id, componentId);
    const blocks = (revision.content as { blocks?: unknown })?.blocks;
    if (!Array.isArray(blocks)) {
      throw new BadRequestException({ code: "INVALID_REVISION", message: "Revision content is malformed" });
    }
    await this.validatePayload(site.id, blocks, row.id);
    row.blocks = blocks;
    row.draftVersion += 1;
    row.updatedByUserId = actorUserId;
    const saved = await this.components.save(row);
    await this.snapshot(saved, "restore", actorUserId, `restored #${revision.revisionNumber}`);
    await this.audit.record({
      action: "component.revision_restored",
      actorUserId,
      organizationId: site.organizationId,
      siteId: site.id,
      resourceType: "reusable_component",
      resourceId: saved.id,
      metadata: { revisionNumber: revision.revisionNumber },
    });
    return saved;
  }

  private async snapshot(
    row: ReusableComponent,
    changeKind: string,
    actorUserId: string | null,
    label: string | null,
  ): Promise<void> {
    const latest = await this.revisions.findOne({ where: { componentId: row.id }, order: { revisionNumber: "DESC" } });
    const revision = await this.revisions.save(
      this.revisions.create({
        id: randomUUID(),
        componentId: row.id,
        revisionNumber: (latest?.revisionNumber ?? 0) + 1,
        content: { blocks: row.blocks },
        label,
        changeKind,
        createdByUserId: actorUserId,
      }),
    );
    const cutoff = revision.revisionNumber - MAX_REVISIONS;
    if (cutoff > 0) {
      const excess = await this.revisions.find({
        where: { componentId: row.id, revisionNumber: LessThanOrEqual(cutoff) },
        select: ["id"],
      });
      if (excess.length > 0) await this.revisions.delete(excess.map((entry) => entry.id));
    }
  }

  /* --------------------------------------------------------------- usage */

  /**
   * Where a component is referenced: page drafts, active publications,
   * header/footer documents (draft + published) and other components. One
   * pass per call — Redis-cached in the performance phase (KI-12).
   */
  async usageMap(siteId: string): Promise<Map<string, ComponentUsageEntry[]>> {
    const map = new Map<string, ComponentUsageEntry[]>();
    const walk = (blocks: unknown, entry: ComponentUsageEntry): void => {
      if (!Array.isArray(blocks)) return;
      for (const block of blocks as ContentBlock[]) {
        if (!block || typeof block !== "object") continue;
        if (block.type === "component-ref") {
          const cid = (block.props as { componentId?: unknown } | undefined)?.componentId;
          if (typeof cid === "string" && cid.trim()) {
            const list = map.get(cid.trim()) ?? [];
            list.push(entry);
            map.set(cid.trim(), list);
          }
        }
        if (block.children) walk(block.children, entry);
      }
    };

    const pages = await this.pages.find({
      where: { siteId, deletedAt: IsNull() },
      select: ["id", "slug", "title", "content"],
    });
    const titles = new Map(pages.map((row) => [row.id, row.title]));
    for (const row of pages) {
      walk((row.content as { blocks?: unknown } | null)?.blocks, {
        type: "page",
        id: row.id,
        name: row.title,
        scope: "draft",
        detail: row.slug,
      });
    }
    const active = await this.publications.find({
      where: { siteId, isActive: true },
      select: ["pageId", "content"],
    });
    for (const publication of active) {
      walk((publication.content as { blocks?: unknown } | null)?.blocks, {
        type: "page",
        id: publication.pageId,
        name: titles.get(publication.pageId) ?? "Page",
        scope: "published",
      });
    }
    const docs = await this.docs.find({
      where: { siteId, kind: In(["header", "footer"]) },
      select: ["id", "kind", "draft", "published"],
    });
    for (const doc of docs) {
      walk((doc.draft as { blocks?: unknown } | null)?.blocks, { type: "document", id: doc.id, name: doc.kind, scope: "draft" });
      walk((doc.published as { blocks?: unknown } | null)?.blocks, { type: "document", id: doc.id, name: doc.kind, scope: "published" });
    }
    const comps = await this.components.find({
      where: { siteId },
      select: ["id", "name", "blocks", "publishedBlocks"],
    });
    for (const comp of comps) {
      walk(comp.blocks, { type: "component", id: comp.id, name: comp.name, scope: "draft" });
      walk(comp.publishedBlocks ?? [], { type: "component", id: comp.id, name: comp.name, scope: "published" });
    }
    return map;
  }

  async usageList(siteId: string, componentId: string): Promise<ComponentUsageEntry[]> {
    await this.findOrThrow(siteId, componentId);
    const usage = await this.usageMap(siteId);
    return usage.get(componentId) ?? [];
  }

  /* ---------------------------------------------------------- hydration */

  /**
   * Published-content map for the builder canvas and public resolver.
   * Only status 'published' components resolve (drafts never reach public
   * output; the canvas shows the same fallback warning as published pages).
   */
  async publishedMap(siteId: string): Promise<Record<string, { name: string; category: string; blocks: ContentBlock[]; publishedVersion: number }>> {
    const rows = await this.components.find({
      where: { siteId, status: "published" },
      select: ["id", "name", "category", "publishedBlocks", "publishedVersion"],
    });
    const map: Record<string, { name: string; category: string; blocks: ContentBlock[]; publishedVersion: number }> = {};
    for (const row of rows) {
      if (!Array.isArray(row.publishedBlocks)) continue;
      map[row.id] = {
        name: row.name,
        category: row.category,
        blocks: row.publishedBlocks as ContentBlock[],
        publishedVersion: row.publishedVersion,
      };
    }
    return map;
  }

  /**
   * Expand every `component-ref` in `blocks` into real content:
   *  - mode "published": publishedBlocks only; unresolved/archived/cyclic refs
   *    are DROPPED (safe public fallback — never draft data).
   *  - mode "draft" (tokened previews): draft blocks preferred, published as
   *    fallback; unresolved refs are KEPT so the renderer's warning box shows.
   * Expanded blocks receive deterministic per-instance ids (unique within the
   * page, stable across renders of the same content) and nested refs recurse
   * under a visited-set + depth cap.
   */
  async hydrate(siteId: string, blocks: ContentBlock[] | null | undefined, mode: "published" | "draft"): Promise<HydrateResult> {
    const input = Array.isArray(blocks) ? blocks : [];
    // Deep scan: refs may be nested inside containers, not just top-level.
    const containsRef = (list: ContentBlock[] | null | undefined): boolean =>
      (list ?? []).some((block) => block?.type === "component-ref" || containsRef(block?.children));
    if (!containsRef(input)) {
      return { blocks: input, componentVersions: [] };
    }
    const rows = await this.components.find({
      where: { siteId },
      select: ["id", "name", "status", "blocks", "publishedBlocks", "publishedVersion"],
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    const versions: number[] = [];
    let seq = 0;

    const sanitize = (value: string): string => value.replace(/[^a-zA-Z0-9_-]/g, "");

    const expand = (list: ContentBlock[], visited: Set<string>, depth: number): ContentBlock[] => {
      const out: ContentBlock[] = [];
      for (const block of list) {
        if (!block || typeof block !== "object") continue;
        if (block.type === "component-ref") {
          const cid = typeof (block.props as { componentId?: unknown } | undefined)?.componentId === "string"
            ? ((block.props as { componentId: string }).componentId ?? "").trim()
            : "";
          const comp = cid ? byId.get(cid) : undefined;
          const resolvable =
            comp !== undefined &&
            comp.status !== "archived" &&
            !visited.has(cid) &&
            depth < MAX_COMPONENT_DEPTH;
          const content = resolvable
            ? mode === "draft"
              ? ((Array.isArray(comp!.blocks) ? comp!.blocks : comp!.publishedBlocks) as ContentBlock[] | null)
              : ((Array.isArray(comp!.publishedBlocks) ? comp!.publishedBlocks : null) as ContentBlock[] | null)
            : null;
          if (!content) {
            // Unresolved: keep in draft mode (warning box), drop in public.
            if (mode === "draft") out.push(block);
            continue;
          }
          if (mode === "published" && comp && comp.publishedVersion > 0) versions.push(comp.publishedVersion);
          const nextVisited = new Set(visited);
          nextVisited.add(cid);
          seq += 1;
          const tag = `c${seq.toString(36)}`;
          const used = new Set<string>();
          const reid = (source: ContentBlock): ContentBlock => {
            const base = `${tag}-${sanitize(source.id).slice(0, 28) || "blk"}`;
            let candidate = base;
            let suffix = 2;
            while (used.has(candidate)) {
              candidate = `${base}-${suffix}`;
              suffix += 1;
            }
            used.add(candidate);
            return { ...source, id: candidate, children: source.children ? source.children.map(reid) : source.children };
          };
          out.push(...expand(content.map(reid), nextVisited, depth + 1));
          continue;
        }
        if (block.children && block.children.length > 0) {
          out.push({ ...block, children: expand(block.children, visited, depth + 1) });
        } else {
          out.push(block);
        }
      }
      return out;
    };

    return { blocks: expand(input, new Set(), 0), componentVersions: versions };
  }
}