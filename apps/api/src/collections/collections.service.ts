import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { randomUUID } from "node:crypto";
import { In, IsNull, LessThanOrEqual, Repository } from "typeorm";
import { AuditService } from "../platform/audit.service";
import { Collection, CollectionEntry, CollectionEntryRevision, CollectionField } from "../entities";

export const COLLECTION_FIELD_TYPES = [
  "text",
  "textarea",
  "number",
  "boolean",
  "date",
  "select",
  "image",
  "url",
  "reference",
] as const;
export type CollectionFieldType = (typeof COLLECTION_FIELD_TYPES)[number];

export interface CollectionFieldDef {
  fieldKey: string;
  type: CollectionFieldType;
  label: string;
  required?: boolean;
  options?: { label: string; value: string }[];
  referenceCollectionId?: string | null;
  sortOrder?: number;
}

export interface CollectionSettings {
  titleField?: string;
  slugField?: string;
  excerptField?: string;
  imageField?: string;
  bodyField?: string;
  listLayout?: "cards" | "list" | "masonry" | "rows";
  listPageSize?: number;
  listColumns?: number;
  listOrderBy?: "published-desc" | "published-asc" | "title-asc" | "manual";
}

export interface ResolvedCollectionEntry {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  image: string | null;
  publishedAt: string | null;
  publishedVersion: number;
  sortOrder: number;
  /** Sanitized published data (what the public site may render). */
  data: Record<string, unknown>;
}

export interface ResolvedCollection {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  hasRoutes: boolean;
  settings: CollectionSettings;
  fields: CollectionFieldDef[];
  entries: ResolvedCollectionEntry[];
}

const FIELD_KEY_PATTERN = /^[a-z][a-z0-9_]{1,63}$/;
const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,118}$/;
const ENTRY_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,189}$/;
const MAX_FIELDS = 60;
const MAX_ENTRIES_IN_MAP = 100;
const MAX_REVISIONS = 100;
const TEXT_CAP = 2000;
const TEXTAREA_CAP = 20000;
const URL_CAP = 2048;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIST_LAYOUTS = ["cards", "list", "masonry", "rows"] as const;
const LIST_ORDERS = ["published-desc", "published-asc", "title-asc", "manual"] as const;

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 190);
}

/** A theme manifest collection seed (structurally matches themeManifestSchema.collections). */
export interface ThemeCollectionSeed {
  slug: string;
  name: string;
  description?: string | null;
  hasRoutes?: boolean;
  fields: { key: string; label: string; type: string; required?: boolean; options?: string[] }[];
  sampleEntries?: Record<string, unknown>[];
}

/** Manifest seed field types → runtime collection field types (ADR-023). */
const SEED_FIELD_TYPE_MAP: Record<string, CollectionFieldType> = {
  text: "text",
  "rich-text": "textarea",
  number: "number",
  boolean: "boolean",
  date: "date",
  media: "image",
  select: "select",
  json: "text",
};

/** Derive presentation settings for a seeded collection (title/body/image mappers). */
function deriveCollectionSettings(defs: CollectionFieldDef[]): CollectionSettings {
  const titleField = defs.find((d) => d.type === "text" || d.type === "textarea")?.fieldKey;
  const bodyField = defs.find((d) => d.type === "textarea" && d.fieldKey !== titleField)?.fieldKey;
  return {
    titleField,
    slugField: titleField,
    bodyField,
    imageField: defs.find((d) => d.type === "image")?.fieldKey,
  };
}

/**
 * Dynamic collections (P1-C2 / ADR-022): schema-managed content types whose
 * entries follow the established draft/published versioning pattern — the
 * public site resolves ONLY `publishedData` snapshots, dashboard edits are
 * drafts until published, and every save/publish/restore snapshots a bounded
 * revision history.
 */
@Injectable()
export class CollectionsService {
  constructor(
    @InjectRepository(Collection) private readonly collections: Repository<Collection>,
    @InjectRepository(CollectionField) private readonly fields: Repository<CollectionField>,
    @InjectRepository(CollectionEntry) private readonly entries: Repository<CollectionEntry>,
    @InjectRepository(CollectionEntryRevision) private readonly revisions: Repository<CollectionEntryRevision>,
    private readonly audit: AuditService,
  ) {}

  /* ------------------------------------------------------------ validation */

  private validateFieldList(input: unknown, siteId: string, selfCollectionId: string | null): CollectionFieldDef[] {
    if (!Array.isArray(input)) {
      throw new BadRequestException({ code: "INVALID_FIELDS", message: "Fields must be an array" });
    }
    if (input.length > MAX_FIELDS) {
      throw new BadRequestException({ code: "INVALID_FIELDS", message: `A collection may define at most ${MAX_FIELDS} fields` });
    }
    const seen = new Set<string>();
    const cleaned: CollectionFieldDef[] = [];
    for (const [index, raw] of (input as unknown[]).entries()) {
      const at = `fields[${index}]`;
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        throw new BadRequestException({ code: "INVALID_FIELDS", message: `${at}: each field must be an object` });
      }
      const record = raw as Record<string, unknown>;
      const fieldKey = typeof record.fieldKey === "string" ? record.fieldKey.trim() : "";
      if (!FIELD_KEY_PATTERN.test(fieldKey)) {
        throw new BadRequestException({
          code: "INVALID_FIELDS",
          message: `${at}.fieldKey: use lowercase letters, digits and underscores, starting with a letter (2-64 chars)`,
        });
      }
      if (seen.has(fieldKey)) {
        throw new BadRequestException({ code: "INVALID_FIELDS", message: `${at}.fieldKey: duplicate field "${fieldKey}"` });
      }
      seen.add(fieldKey);
      const type = String(record.type ?? "");
      if (!(COLLECTION_FIELD_TYPES as readonly string[]).includes(type)) {
        throw new BadRequestException({ code: "INVALID_FIELDS", message: `${at}.type: unsupported field type "${type.slice(0, 40)}"` });
      }
      const label = typeof record.label === "string" ? record.label.trim() : "";
      if (label.length < 1 || label.length > 160) {
        throw new BadRequestException({ code: "INVALID_FIELDS", message: `${at}.label: required, 1-160 characters` });
      }
      const def: CollectionFieldDef = {
        fieldKey,
        type: type as CollectionFieldType,
        label,
        required: record.required === true,
      };
      if (def.type === "select") {
        if (!Array.isArray(record.options) || record.options.length === 0) {
          throw new BadRequestException({ code: "INVALID_FIELDS", message: `${at}: select fields need at least one option` });
        }
        if ((record.options as unknown[]).length > 50) {
          throw new BadRequestException({ code: "INVALID_FIELDS", message: `${at}.options: at most 50 options` });
        }
        const values = new Set<string>();
        def.options = (record.options as Record<string, unknown>[]).map((option, optionIndex) => {
          const optionLabel = typeof option?.label === "string" ? option.label.trim() : "";
          const optionValue = typeof option?.value === "string" ? option.value.trim() : optionLabel;
          if (optionLabel.length < 1 || optionLabel.length > 160) {
            throw new BadRequestException({ code: "INVALID_FIELDS", message: `${at}.options[${optionIndex}].label: 1-160 characters` });
          }
          if (optionValue.length < 1 || optionValue.length > 160 || values.has(optionValue)) {
            throw new BadRequestException({ code: "INVALID_FIELDS", message: `${at}.options[${optionIndex}].value: required and unique (1-160 chars)` });
          }
          values.add(optionValue);
          return { label: optionLabel, value: optionValue };
        });
      } else if (record.options !== undefined && record.options !== null) {
        throw new BadRequestException({ code: "INVALID_FIELDS", message: `${at}.options: only select fields accept options` });
      }
      if (def.type === "reference") {
        const target = typeof record.referenceCollectionId === "string" ? record.referenceCollectionId : "";
        if (!target || !UUID_PATTERN.test(target)) {
          throw new BadRequestException({ code: "INVALID_FIELDS", message: `${at}.referenceCollectionId: required for reference fields` });
        }
        if (target === selfCollectionId) {
          throw new BadRequestException({ code: "INVALID_FIELDS", message: `${at}: a collection cannot reference itself` });
        }
        def.referenceCollectionId = target;
      }
      cleaned.push(def);
    }
    // Reference targets must exist on the same site (checked against DB).
    void siteId;
    return cleaned;
  }

  private async assertReferenceTargets(siteId: string, defs: CollectionFieldDef[]): Promise<void> {
    const targets = defs.filter((def) => def.type === "reference" && def.referenceCollectionId).map((def) => def.referenceCollectionId as string);
    if (targets.length === 0) return;
    const existing = await this.collections.find({ where: { siteId, id: In([...new Set(targets)]) }, select: ["id"] });
    const known = new Set(existing.map((row) => row.id));
    const missing = [...new Set(targets)].filter((target) => !known.has(target));
    if (missing.length > 0) {
      throw new BadRequestException({ code: "INVALID_FIELDS", message: `Reference targets not found on this site: ${missing.join(", ")}` });
    }
  }

  private validateSettings(
    input: unknown,
    defs: CollectionFieldDef[],
    existing?: CollectionSettings | null,
    options: { requireFieldRefs?: boolean } = {},
  ): CollectionSettings {
    const raw = (input && typeof input === "object" && !Array.isArray(input) ? input : {}) as Record<string, unknown>;
    const settings: CollectionSettings = {};
    const fieldKeys = new Set(defs.map((def) => def.fieldKey));
    // Field references are only enforced when the field set is known to be
    // final: a collection is created BEFORE its fields exist (POST collection
    // → PUT fields), so create-time validation checks shape only. Stale
    // references degrade gracefully at render time (presentation fallbacks).
    const requireFieldRefs = options.requireFieldRefs !== false;
    const fieldRef = (name: "titleField" | "slugField" | "excerptField" | "imageField" | "bodyField"): void => {
      const value = raw[name];
      if (value === undefined || value === null || value === "") return;
      if (typeof value !== "string" || (requireFieldRefs && !fieldKeys.has(value))) {
        throw new BadRequestException({ code: "INVALID_SETTINGS", message: `settings.${name}: must reference a field of this collection` });
      }
      if (typeof value === "string") settings[name] = value;
    };
    fieldRef("titleField");
    fieldRef("slugField");
    fieldRef("excerptField");
    fieldRef("imageField");
    fieldRef("bodyField");
    if (raw.listLayout !== undefined && raw.listLayout !== null && raw.listLayout !== "") {
      if (!(LIST_LAYOUTS as readonly string[]).includes(String(raw.listLayout))) {
        throw new BadRequestException({ code: "INVALID_SETTINGS", message: `settings.listLayout: one of ${LIST_LAYOUTS.join(", ")}` });
      }
      settings.listLayout = raw.listLayout as CollectionSettings["listLayout"];
    }
    if (raw.listPageSize !== undefined && raw.listPageSize !== null && raw.listPageSize !== "") {
      const parsed = Number(raw.listPageSize);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 48) {
        throw new BadRequestException({ code: "INVALID_SETTINGS", message: "settings.listPageSize: integer 1-48" });
      }
      settings.listPageSize = parsed;
    }
    if (raw.listColumns !== undefined && raw.listColumns !== null && raw.listColumns !== "") {
      const parsed = Number(raw.listColumns);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 4) {
        throw new BadRequestException({ code: "INVALID_SETTINGS", message: "settings.listColumns: integer 1-4" });
      }
      settings.listColumns = parsed;
    }
    if (raw.listOrderBy !== undefined && raw.listOrderBy !== null && raw.listOrderBy !== "") {
      if (!(LIST_ORDERS as readonly string[]).includes(String(raw.listOrderBy))) {
        throw new BadRequestException({ code: "INVALID_SETTINGS", message: `settings.listOrderBy: one of ${LIST_ORDERS.join(", ")}` });
      }
      settings.listOrderBy = raw.listOrderBy as CollectionSettings["listOrderBy"];
    }
    void existing;
    return settings;
  }

  /**
   * Validate + sanitize entry data against the collection fields. Unknown
   * keys are stripped (schema evolution must not brick existing entries);
   * required fields and per-type rules are enforced.
   */
  private cleanEntryData(defs: CollectionFieldDef[], data: unknown): { clean: Record<string, unknown>; errors: { key: string; message: string }[] } {
    const errors: { key: string; message: string }[] = [];
    const clean: Record<string, unknown> = {};
    const source = (data && typeof data === "object" && !Array.isArray(data) ? data : {}) as Record<string, unknown>;
    for (const def of defs) {
      const raw = source[def.fieldKey];
      const label = def.label;
      const isEmpty = (value: unknown): boolean =>
        value === undefined || value === null || (typeof value === "string" && value.trim() === "");
      if (def.required && (isEmpty(raw) || (def.type === "boolean" && raw !== true))) {
        errors.push({ key: def.fieldKey, message: `${label} is required` });
        continue;
      }
      if (isEmpty(raw)) {
        if (def.type === "boolean") clean[def.fieldKey] = false;
        continue;
      }
      switch (def.type) {
        case "number": {
          const parsed = typeof raw === "number" ? raw : Number(String(raw).trim());
          if (!Number.isFinite(parsed)) errors.push({ key: def.fieldKey, message: `${label} must be a number` });
          else clean[def.fieldKey] = parsed;
          break;
        }
        case "boolean":
          clean[def.fieldKey] = raw === true || raw === "true" || raw === "1" || raw === "on";
          break;
        case "date": {
          const value = String(raw).trim();
          if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) {
            errors.push({ key: def.fieldKey, message: `${label} must be a valid date (YYYY-MM-DD)` });
          } else clean[def.fieldKey] = value;
          break;
        }
        case "select": {
          const value = String(raw);
          const allowed = new Set((def.options ?? []).map((option) => option.value));
          if (!allowed.has(value)) errors.push({ key: def.fieldKey, message: `${label}: choose one of the available options` });
          else clean[def.fieldKey] = value;
          break;
        }
        case "image": {
          const value = String(raw).trim();
          if (value.length > URL_CAP || !(UUID_PATTERN.test(value) || /^https?:\/\//i.test(value))) {
            errors.push({ key: def.fieldKey, message: `${label} must be a media reference or http(s) URL` });
          } else clean[def.fieldKey] = value;
          break;
        }
        case "url": {
          const value = String(raw).trim().slice(0, URL_CAP);
          if (!/^(https?:\/\/|\/(?!\/))/i.test(value)) errors.push({ key: def.fieldKey, message: `${label} must be a valid URL` });
          else clean[def.fieldKey] = value;
          break;
        }
        case "reference": {
          const value = String(raw).trim().slice(0, 64);
          clean[def.fieldKey] = value;
          break;
        }
        default: {
          const cap = def.type === "textarea" ? TEXTAREA_CAP : TEXT_CAP;
          const value = String(raw).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "").trim().slice(0, cap);
          if (def.type === "textarea" && value.length > TEXTAREA_CAP) {
            errors.push({ key: def.fieldKey, message: `${label} must be at most ${TEXTAREA_CAP} characters` });
          } else clean[def.fieldKey] = value;
        }
      }
    }
    return { clean, errors };
  }

  /* ----------------------------------------------------------- collections */

  private async findOrThrow(siteId: string, collectionId: string): Promise<Collection> {
    const found = await this.collections.findOne({ where: { id: collectionId, siteId } });
    if (!found) throw new NotFoundException({ code: "COLLECTION_NOT_FOUND", message: "Collection not found" });
    return found;
  }

  async listFields(siteId: string, collectionId: string): Promise<CollectionField[]> {
    await this.findOrThrow(siteId, collectionId);
    return this.fields.find({ where: { collectionId }, order: { sortOrder: "ASC", fieldKey: "ASC" } });
  }

  async list(siteId: string, query: { search?: string; page?: number; pageSize?: number } = {}) {
    const qb = this.collections.createQueryBuilder("c").where("c.siteId = :siteId", { siteId });
    if (query.search?.trim()) {
      qb.andWhere("(c.name LIKE :like OR c.slug LIKE :like)", { like: `%${query.search.trim().slice(0, 80)}%` });
    }
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 24));
    qb.orderBy("c.updatedAt", "DESC").skip((page - 1) * pageSize).take(pageSize);
    const [rows, total] = await qb.getManyAndCount();
    const ids = rows.map((row) => row.id);
    const countRows = ids.length
      ? await this.entries
          .createQueryBuilder("e")
          .select("e.collectionId", "collectionId")
          .addSelect("COUNT(*)", "total")
          .addSelect("SUM(CASE WHEN e.status = 'published' THEN 1 ELSE 0 END)", "published")
          .where("e.collectionId IN (:...ids)", { ids })
          .andWhere("e.deletedAt IS NULL")
          .groupBy("e.collectionId")
          .getRawMany<{ collectionId: string; total: string; published: string }>()
      : [];
    const counts = new Map(countRows.map((row) => [row.collectionId, { total: Number(row.total), published: Number(row.published) }]));
    return {
      items: rows.map((row) => ({
        id: row.id,
        name: row.name,
        slug: row.slug,
        description: row.description,
        hasRoutes: row.hasRoutes,
        routeBase: row.routeBase,
        schemaVersion: row.schemaVersion,
        entryCount: counts.get(row.id)?.total ?? 0,
        publishedCount: counts.get(row.id)?.published ?? 0,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      })),
      meta: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    };
  }

  async get(siteId: string, collectionId: string) {
    const row = await this.findOrThrow(siteId, collectionId);
    const fieldRows = await this.listFields(siteId, collectionId);
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      description: row.description,
      settings: (row.settings ?? {}) as CollectionSettings,
      hasRoutes: row.hasRoutes,
      routeBase: row.routeBase,
      schemaVersion: row.schemaVersion,
      fields: fieldRows.map((field) => this.fieldToDef(field)),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private fieldToDef(field: CollectionField): CollectionFieldDef {
    const def: CollectionFieldDef = {
      fieldKey: field.fieldKey,
      type: field.type as CollectionFieldType,
      label: field.label,
      required: field.required,
      sortOrder: field.sortOrder,
    };
    if (field.options && typeof field.options === "object") {
      const parsed = field.options as { options?: { label: string; value: string }[] };
      if (Array.isArray(parsed.options)) def.options = parsed.options;
    }
    if (field.referenceCollectionId) def.referenceCollectionId = field.referenceCollectionId;
    return def;
  }

  async create(
    site: { id: string; organizationId: string | null },
    input: { name?: string; slug?: string; description?: string; settings?: unknown; hasRoutes?: boolean },
    actorUserId: string,
  ): Promise<Collection> {
    const name = String(input.name ?? "").trim();
    if (name.length < 2 || name.length > 160) {
      throw new BadRequestException({ code: "INVALID_COLLECTION_NAME", message: "Collection name must be 2-160 characters" });
    }
    let slug = typeof input.slug === "string" && input.slug.trim() ? input.slug.trim().toLowerCase() : slugify(name);
    if (!SLUG_PATTERN.test(slug)) {
      throw new BadRequestException({
        code: "INVALID_SLUG",
        message: "Slug must be lowercase letters, digits and dashes, start with a letter or digit (2-120 chars)",
      });
    }
    if (await this.collections.findOne({ where: { siteId: site.id, slug } })) {
      throw new ConflictException({ code: "SLUG_TAKEN", message: `The slug "${slug}" is already used on this site` });
    }
    const description = typeof input.description === "string" ? input.description.trim().slice(0, 500) : "";
    // Fields do not exist yet at creation — validate settings shape only.
    const settings = this.validateSettings(input.settings ?? {}, [], undefined, { requireFieldRefs: false });
    const row = await this.collections.save(
      this.collections.create({
        id: randomUUID(),
        siteId: site.id,
        slug,
        name,
        description: description || null,
        settings: settings as Record<string, unknown>,
        hasRoutes: input.hasRoutes === true,
        routeBase: slug,
        schemaVersion: 1,
      }),
    );
    await this.audit.record({
      action: "collection.created",
      actorUserId,
      organizationId: site.organizationId,
      siteId: site.id,
      resourceType: "collection",
      resourceId: row.id,
      metadata: { name, slug },
    });
    return row;
  }

  async update(
    site: { id: string; organizationId: string | null },
    collectionId: string,
    input: { name?: string; description?: string; settings?: unknown; hasRoutes?: boolean; expectedSchemaVersion?: number },
    actorUserId: string,
  ): Promise<Collection> {
    const row = await this.findOrThrow(site.id, collectionId);
    if (input.expectedSchemaVersion !== undefined && input.expectedSchemaVersion !== row.schemaVersion) {
      throw new ConflictException({
        code: "VERSION_CONFLICT",
        message: "This collection schema changed since you opened it. Reload to get the latest version.",
        details: { expected: input.expectedSchemaVersion, actual: row.schemaVersion },
      });
    }
    const fieldRows = await this.listFields(site.id, collectionId);
    const defs = fieldRows.map((field) => this.fieldToDef(field));
    if (input.name !== undefined) {
      const name = String(input.name).trim();
      if (name.length < 2 || name.length > 160) {
        throw new BadRequestException({ code: "INVALID_COLLECTION_NAME", message: "Collection name must be 2-160 characters" });
      }
      row.name = name;
    }
    if (input.description !== undefined) {
      row.description = typeof input.description === "string" ? input.description.trim().slice(0, 500) || null : null;
    }
    if (input.settings !== undefined) {
      row.settings = this.validateSettings(input.settings, defs, (row.settings ?? undefined) as CollectionSettings | undefined) as Record<string, unknown>;
      row.schemaVersion += 1;
    }
    if (input.hasRoutes !== undefined) {
      row.hasRoutes = input.hasRoutes === true;
    }
    const saved = await this.collections.save(row);
    await this.audit.record({
      action: "collection.updated",
      actorUserId,
      organizationId: site.organizationId,
      siteId: site.id,
      resourceType: "collection",
      resourceId: saved.id,
      metadata: { schemaVersion: saved.schemaVersion, hasRoutes: saved.hasRoutes },
    });
    return saved;
  }

  async replaceFields(
    site: { id: string; organizationId: string | null },
    collectionId: string,
    input: unknown,
    expectedSchemaVersion: number | undefined,
    actorUserId: string,
  ): Promise<CollectionField[]> {
    const row = await this.findOrThrow(site.id, collectionId);
    if (expectedSchemaVersion !== undefined && expectedSchemaVersion !== row.schemaVersion) {
      throw new ConflictException({
        code: "VERSION_CONFLICT",
        message: "This collection schema changed since you opened it. Reload to get the latest version.",
        details: { expected: expectedSchemaVersion, actual: row.schemaVersion },
      });
    }
    const defs = this.validateFieldList(input, site.id, collectionId);
    await this.assertReferenceTargets(site.id, defs);
    const existing = await this.fields.find({ where: { collectionId } });
    if (existing.length > 0) await this.fields.delete(existing.map((field) => field.id));
    const saved = await this.fields.save(
      defs.map((def, index) =>
        this.fields.create({
          id: randomUUID(),
          collectionId,
          fieldKey: def.fieldKey,
          type: def.type,
          label: def.label,
          required: def.required === true,
          options: def.options ? { options: def.options } : null,
          referenceCollectionId: def.referenceCollectionId ?? null,
          sortOrder: index,
        }),
      ),
    );
    row.schemaVersion += 1;
    await this.collections.save(row);
    await this.audit.record({
      action: "collection.fields_replaced",
      actorUserId,
      organizationId: site.organizationId,
      siteId: site.id,
      resourceType: "collection",
      resourceId: collectionId,
      metadata: { count: saved.length, schemaVersion: row.schemaVersion },
    });
    return saved;
  }

  /** Hard delete: cascades fields, entries and revisions (audited). */
  async remove(site: { id: string; organizationId: string | null }, collectionId: string, actorUserId: string): Promise<void> {
    const row = await this.findOrThrow(site.id, collectionId);
    const entryRows = await this.entries.find({ where: { collectionId }, select: ["id"] });
    if (entryRows.length > 0) {
      await this.revisions
        .createQueryBuilder()
        .delete()
        .where("entryId IN (:...entryIds)", { entryIds: entryRows.map((entry) => entry.id) })
        .execute();
      await this.entries.delete(entryRows.map((entry) => entry.id));
    }
    const fieldRows = await this.fields.find({ where: { collectionId }, select: ["id"] });
    if (fieldRows.length > 0) await this.fields.delete(fieldRows.map((field) => field.id));
    await this.collections.delete(row.id);
    await this.audit.record({
      action: "collection.deleted",
      actorUserId,
      organizationId: site.organizationId,
      siteId: site.id,
      resourceType: "collection",
      resourceId: collectionId,
      metadata: { name: row.name, entriesRemoved: entryRows.length },
    });
  }

  /* --------------------------------------------------------------- entries */

  private async findEntryOrThrow(siteId: string, collectionId: string, entryId: string): Promise<CollectionEntry> {
    const found = await this.entries.findOne({ where: { id: entryId, collectionId, siteId, deletedAt: IsNull() } });
    if (!found) throw new NotFoundException({ code: "ENTRY_NOT_FOUND", message: "Entry not found" });
    return found;
  }

  private async uniqueSlug(collectionId: string, base: string, excludeEntryId?: string): Promise<string> {
    let candidate = base.slice(0, 180) || "entry";
    let n = 2;
    // Probe WITHOUT a deletedAt filter: the DB unique index (collectionId, slug)
    // covers soft-deleted rows too, so they must not be reused.
    for (let attempt = 0; attempt < 200; attempt += 1) {
      const existing = await this.entries.findOne({ where: { collectionId, slug: candidate }, select: ["id"] });
      const clash = existing && existing.id !== excludeEntryId;
      if (!clash) return candidate;
      candidate = `${base.slice(0, 170)}-${n}`;
      n += 1;
    }
    throw new ConflictException({ code: "SLUG_TAKEN", message: "Could not derive a unique slug for this entry" });
  }

  private titleSourceValue(defs: CollectionFieldDef[], settings: CollectionSettings, data: Record<string, unknown>): string {
    const pick = (key?: string): string => {
      if (!key) return "";
      const value = data[key];
      return typeof value === "string" || typeof value === "number" ? String(value) : "";
    };
    const bySettings = pick(settings.titleField);
    if (bySettings) return bySettings;
    const titleField = defs.find((def) => def.fieldKey === "title" && (def.type === "text" || def.type === "textarea"));
    if (titleField) return pick(titleField.fieldKey);
    const firstText = defs.find((def) => def.type === "text" || def.type === "textarea");
    return firstText ? pick(firstText.fieldKey) : "";
  }

  async listEntries(
    siteId: string,
    collectionId: string,
    query: { status?: string; search?: string; page?: number; pageSize?: number } = {},
  ) {
    await this.findOrThrow(siteId, collectionId);
    const qb = this.entries.createQueryBuilder("e").where("e.collectionId = :collectionId", { collectionId }).andWhere("e.deletedAt IS NULL");
    if (query.status && ["draft", "published", "archived"].includes(query.status)) {
      qb.andWhere("e.status = :status", { status: query.status });
    }
    if (query.search?.trim()) {
      qb.andWhere("CAST(e.data AS CHAR) LIKE :like", { like: `%${query.search.trim().slice(0, 80)}%` });
    }
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 25));
    qb.orderBy("e.updatedAt", "DESC").skip((page - 1) * pageSize).take(pageSize);
    const [rows, total] = await qb.getManyAndCount();
    return {
      items: rows.map((row) => ({
        id: row.id,
        slug: row.slug,
        status: row.status,
        version: row.version,
        publishedVersion: row.publishedVersion,
        sortOrder: row.sortOrder,
        data: row.data,
        hasUnpublishedChanges:
          row.status === "published" && JSON.stringify(row.data ?? null) !== JSON.stringify(row.publishedData ?? null),
        publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      })),
      meta: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    };
  }

  async getEntry(siteId: string, collectionId: string, entryId: string) {
    const row = await this.findEntryOrThrow(siteId, collectionId, entryId);
    return {
      id: row.id,
      slug: row.slug,
      status: row.status,
      version: row.version,
      publishedVersion: row.publishedVersion,
      sortOrder: row.sortOrder,
      data: row.data,
      publishedData: row.publishedData,
      hasUnpublishedChanges:
        row.status === "published" && JSON.stringify(row.data ?? null) !== JSON.stringify(row.publishedData ?? null),
      publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async createEntry(
    site: { id: string; organizationId: string | null },
    collectionId: string,
    input: { slug?: string; data?: unknown; sortOrder?: number },
    actorUserId: string,
  ): Promise<CollectionEntry> {
    const collection = await this.findOrThrow(site.id, collectionId);
    const defs = (await this.listFields(site.id, collectionId)).map((field) => this.fieldToDef(field));
    const { clean, errors } = this.cleanEntryData(defs, input.data);
    if (errors.length > 0) {
      throw new BadRequestException({
        code: "ENTRY_VALIDATION_FAILED",
        message: "Entry data failed validation",
        details: { errors: errors.slice(0, 20) },
      });
    }
    let slug: string;
    if (typeof input.slug === "string" && input.slug.trim()) {
      slug = input.slug.trim().toLowerCase();
      if (!ENTRY_SLUG_PATTERN.test(slug)) {
        throw new BadRequestException({ code: "INVALID_SLUG", message: "Entry slug must be lowercase letters, digits and dashes" });
      }
      if (await this.entries.findOne({ where: { collectionId, slug } })) {
        throw new ConflictException({ code: "SLUG_TAKEN", message: `The slug "${slug}" is already used in this collection` });
      }
    } else {
      const settings = (collection.settings ?? {}) as CollectionSettings;
      const titleValue = this.titleSourceValue(defs, settings, clean);
      const base = slugify(settings.slugField && typeof clean[settings.slugField] === "string" ? String(clean[settings.slugField]) : titleValue);
      slug = await this.uniqueSlug(collectionId, base || "entry");
    }
    const row = await this.entries.save(
      this.entries.create({
        id: randomUUID(),
        siteId: site.id,
        collectionId,
        slug,
        data: clean,
        publishedData: null,
        status: "draft",
        publishedAt: null,
        publishedVersion: 0,
        sortOrder: Number.isFinite(Number(input.sortOrder)) ? Number(input.sortOrder) : 0,
        createdByUserId: actorUserId,
        updatedByUserId: actorUserId,
      }),
    );
    await this.snapshot(row, "create", actorUserId, null);
    await this.audit.record({
      action: "collection.entry_created",
      actorUserId,
      organizationId: site.organizationId,
      siteId: site.id,
      resourceType: "collection_entry",
      resourceId: row.id,
      metadata: { collectionId, slug },
    });
    return row;
  }

  async updateEntry(
    site: { id: string; organizationId: string | null },
    collectionId: string,
    entryId: string,
    input: { slug?: string; data?: unknown; sortOrder?: number; expectedVersion?: number },
    actorUserId: string,
  ): Promise<CollectionEntry> {
    const row = await this.findEntryOrThrow(site.id, collectionId, entryId);
    if (input.expectedVersion !== undefined && input.expectedVersion !== row.version) {
      throw new ConflictException({
        code: "VERSION_CONFLICT",
        message: "This entry changed since you opened it. Reload to get the latest draft.",
        details: { expected: input.expectedVersion, actual: row.version },
      });
    }
    if (input.data !== undefined) {
      const defs = (await this.listFields(site.id, collectionId)).map((field) => this.fieldToDef(field));
      const { clean, errors } = this.cleanEntryData(defs, input.data);
      if (errors.length > 0) {
        throw new BadRequestException({
          code: "ENTRY_VALIDATION_FAILED",
          message: "Entry data failed validation",
          details: { errors: errors.slice(0, 20) },
        });
      }
      row.data = clean;
    }
    if (input.slug !== undefined && input.slug.trim() && input.slug.trim().toLowerCase() !== row.slug) {
      if (row.status === "published") {
        throw new BadRequestException({
          code: "SLUG_LOCKED",
          message: "Published entry slugs are immutable — the public URL would break. Archive and recreate instead.",
        });
      }
      const slug = input.slug.trim().toLowerCase();
      if (!ENTRY_SLUG_PATTERN.test(slug)) {
        throw new BadRequestException({ code: "INVALID_SLUG", message: "Entry slug must be lowercase letters, digits and dashes" });
      }
      const clash = await this.entries.findOne({ where: { collectionId, slug } });
      if (clash && clash.id !== row.id) {
        throw new ConflictException({ code: "SLUG_TAKEN", message: `The slug "${slug}" is already used in this collection` });
      }
      row.slug = slug;
    }
    if (input.sortOrder !== undefined && Number.isFinite(Number(input.sortOrder))) {
      row.sortOrder = Number(input.sortOrder);
    }
    row.updatedByUserId = actorUserId;
    const saved = await this.entries.save(row);
    await this.snapshot(saved, "update", actorUserId, null);
    await this.audit.record({
      action: "collection.entry_updated",
      actorUserId,
      organizationId: site.organizationId,
      siteId: site.id,
      resourceType: "collection_entry",
      resourceId: saved.id,
      metadata: { version: saved.version },
    });
    return saved;
  }

  async publishEntry(
    site: { id: string; organizationId: string | null },
    collectionId: string,
    entryId: string,
    expectedVersion: number | undefined,
    actorUserId: string,
  ): Promise<CollectionEntry> {
    const row = await this.findEntryOrThrow(site.id, collectionId, entryId);
    if (expectedVersion !== undefined && expectedVersion !== row.version) {
      throw new ConflictException({
        code: "VERSION_CONFLICT",
        message: "The draft changed since you opened it. Reload before publishing.",
        details: { expected: expectedVersion, actual: row.version },
      });
    }
    const defs = (await this.listFields(site.id, collectionId)).map((field) => this.fieldToDef(field));
    const { clean, errors } = this.cleanEntryData(defs, row.data);
    if (errors.length > 0) {
      throw new BadRequestException({
        code: "ENTRY_VALIDATION_FAILED",
        message: "Entry data must validate against the current schema before publishing",
        details: { errors: errors.slice(0, 20) },
      });
    }
    row.publishedData = clean;
    row.publishedVersion += 1;
    row.status = "published";
    row.publishedAt = new Date();
    row.updatedByUserId = actorUserId;
    const saved = await this.entries.save(row);
    await this.snapshot(saved, "publish", actorUserId, null);
    await this.audit.record({
      action: "collection.entry_published",
      actorUserId,
      organizationId: site.organizationId,
      siteId: site.id,
      resourceType: "collection_entry",
      resourceId: saved.id,
      metadata: { publishedVersion: saved.publishedVersion },
    });
    return saved;
  }

  async setEntryStatus(
    site: { id: string; organizationId: string | null },
    collectionId: string,
    entryId: string,
    status: "archived" | "draft",
    actorUserId: string,
  ): Promise<CollectionEntry> {
    const row = await this.findEntryOrThrow(site.id, collectionId, entryId);
    if (status === "archived") {
      row.status = "archived";
    } else {
      row.status = row.publishedData ? "published" : "draft";
    }
    row.updatedByUserId = actorUserId;
    const saved = await this.entries.save(row);
    await this.audit.record({
      action: saved.status === "archived" ? "collection.entry_archived" : "collection.entry_unarchived",
      actorUserId,
      organizationId: site.organizationId,
      siteId: site.id,
      resourceType: "collection_entry",
      resourceId: saved.id,
      metadata: { status: saved.status },
    });
    return saved;
  }

  async deleteEntry(
    site: { id: string; organizationId: string | null },
    collectionId: string,
    entryId: string,
    actorUserId: string,
  ): Promise<void> {
    const row = await this.findEntryOrThrow(site.id, collectionId, entryId);
    row.deletedAt = new Date();
    row.updatedByUserId = actorUserId;
    await this.entries.save(row);
    await this.audit.record({
      action: "collection.entry_deleted",
      actorUserId,
      organizationId: site.organizationId,
      siteId: site.id,
      resourceType: "collection_entry",
      resourceId: row.id,
      metadata: { slug: row.slug },
    });
  }

  /* ------------------------------------------------------------- revisions */

  private async snapshot(row: CollectionEntry, changeKind: string, actorUserId: string | null, label: string | null): Promise<void> {
    const latest = await this.revisions.findOne({ where: { entryId: row.id }, order: { revisionNumber: "DESC" } });
    const revision = await this.revisions.save(
      this.revisions.create({
        id: randomUUID(),
        entryId: row.id,
        revisionNumber: (latest?.revisionNumber ?? 0) + 1,
        content: { data: row.data, slug: row.slug },
        label,
        changeKind,
        createdByUserId: actorUserId,
      }),
    );
    const cutoff = revision.revisionNumber - MAX_REVISIONS;
    if (cutoff > 0) {
      const excess = await this.revisions.find({ where: { entryId: row.id, revisionNumber: LessThanOrEqual(cutoff) }, select: ["id"] });
      if (excess.length > 0) await this.revisions.delete(excess.map((entry) => entry.id));
    }
  }

  async listRevisions(siteId: string, collectionId: string, entryId: string) {
    await this.findEntryOrThrow(siteId, collectionId, entryId);
    const rows = await this.revisions.find({ where: { entryId }, order: { revisionNumber: "DESC" }, take: MAX_REVISIONS });
    return { items: rows.map((row) => ({ ...row, content: undefined })) };
  }

  async getRevision(siteId: string, collectionId: string, entryId: string, revisionId: string) {
    await this.findEntryOrThrow(siteId, collectionId, entryId);
    const found = await this.revisions.findOne({ where: { id: revisionId, entryId } });
    if (!found) throw new NotFoundException({ code: "REVISION_NOT_FOUND", message: "Revision not found" });
    return found;
  }

  async restoreRevision(
    site: { id: string; organizationId: string | null },
    collectionId: string,
    entryId: string,
    revisionId: string,
    actorUserId: string,
  ): Promise<CollectionEntry> {
    const revision = await this.getRevision(site.id, collectionId, entryId, revisionId);
    const row = await this.findEntryOrThrow(site.id, collectionId, entryId);
    const content = (revision.content ?? {}) as { data?: unknown; slug?: string };
    const defs = (await this.listFields(site.id, collectionId)).map((field) => this.fieldToDef(field));
    const { clean, errors } = this.cleanEntryData(defs, content.data);
    if (errors.length > 0) {
      throw new BadRequestException({
        code: "ENTRY_VALIDATION_FAILED",
        message: "Revision data no longer validates against the current schema",
        details: { errors: errors.slice(0, 20) },
      });
    }
    row.data = clean;
    if (typeof content.slug === "string" && content.slug && row.status !== "published") row.slug = content.slug;
    row.updatedByUserId = actorUserId;
    const saved = await this.entries.save(row);
    await this.snapshot(saved, "restore", actorUserId, `restored #${revision.revisionNumber}`);
    await this.audit.record({
      action: "collection.entry_revision_restored",
      actorUserId,
      organizationId: site.organizationId,
      siteId: site.id,
      resourceType: "collection_entry",
      resourceId: saved.id,
      metadata: { revisionNumber: revision.revisionNumber },
    });
    return saved;
  }

  /* ------------------------------------------------- theme seeding (ADR-023) */

  /**
   * Seed the collections a theme manifest declares (blog posts, news, faculty…).
   *
   * Idempotent: an existing collection with the same slug on the site is
   * REUSED (its id returned for reference rewriting) and never re-seeded —
   * user content always wins over theme samples. Fresh collections get their
   * fields, derived presentation settings and sample entries published
   * immediately (theme demo content is public by definition), so `/c/<slug>`
   * routes and collection-list blocks work straight after install.
   *
   * Manifest seed field types map onto the runtime nine: rich-text→textarea,
   * media→image, json→text, select options are bare strings → {label, value}.
   */
  async seedThemeCollections(
    site: { id: string; organizationId: string | null },
    seeds: ThemeCollectionSeed[],
    actorUserId: string,
  ): Promise<{ ids: Map<string, string>; warnings: string[]; seeded: string[] }> {
    const ids = new Map<string, string>();
    const warnings: string[] = [];
    const seeded: string[] = [];
    for (const seed of seeds ?? []) {
      if (!seed || typeof seed.slug !== "string" || !seed.slug) {
        warnings.push("Theme collection seed without a slug was skipped");
        continue;
      }
      let collection = await this.collections.findOne({ where: { siteId: site.id, slug: seed.slug } });
      if (collection) {
        ids.set(seed.slug, collection.id);
        continue;
      }
      // Map manifest field types onto runtime field defs for validation.
      const defs: CollectionFieldDef[] = (seed.fields ?? []).map((field, index) => ({
        fieldKey: field.key,
        type: (SEED_FIELD_TYPE_MAP[field.type] ?? "text") as CollectionFieldType,
        label: field.label,
        required: field.required === true,
        options:
          field.type === "select"
            ? (field.options ?? []).map((value) => ({ label: value, value }))
            : undefined,
        sortOrder: index,
      }));
      const settings = deriveCollectionSettings(defs);
      collection = await this.collections.save(
        this.collections.create({
          id: randomUUID(),
          siteId: site.id,
          slug: seed.slug,
          name: seed.name,
          description: typeof seed.description === "string" ? seed.description.slice(0, 500) : null,
          settings: settings as Record<string, unknown>,
          hasRoutes: seed.hasRoutes !== false,
          routeBase: seed.slug,
          schemaVersion: 1,
        }),
      );
      const fieldRows = defs.map((def) =>
        this.fields.create({
          id: randomUUID(),
          collectionId: collection.id,
          fieldKey: def.fieldKey,
          type: def.type,
          label: def.label,
          required: def.required === true,
          options: def.options ? { options: def.options } : null,
          referenceCollectionId: null,
          sortOrder: def.sortOrder ?? 0,
        }),
      );
      if (fieldRows.length > 0) await this.fields.save(fieldRows);

      let order = 0;
      let entryIndex = 0;
      for (const sample of seed.sampleEntries ?? []) {
        entryIndex += 1;
        const { clean, errors } = this.cleanEntryData(defs, sample);
        if (errors.length > 0) {
          warnings.push(`Collection "${seed.slug}" sample entry #${entryIndex} skipped: ${errors[0].message}`);
          continue;
        }
        const titleValue = this.titleSourceValue(defs, settings, clean);
        const base = slugify(titleValue) || "entry";
        const slug = await this.uniqueSlug(collection.id, base);
        await this.entries.save(
          this.entries.create({
            id: randomUUID(),
            siteId: site.id,
            collectionId: collection.id,
            slug,
            data: clean,
            publishedData: clean,
            status: "published",
            publishedAt: new Date(),
            publishedVersion: 1,
            sortOrder: order,
            createdByUserId: actorUserId,
            updatedByUserId: actorUserId,
          }),
        );
        order += 1;
      }
      ids.set(seed.slug, collection.id);
      seeded.push(seed.slug);
      await this.audit.record({
        action: "collection.theme_seeded",
        actorUserId,
        organizationId: site.organizationId,
        siteId: site.id,
        resourceType: "collection",
        resourceId: collection.id,
        metadata: { slug: seed.slug, name: seed.name, entries: order, hasRoutes: collection.hasRoutes },
      });
    }
    return { ids, warnings, seeded };
  }

  /* ---------------------------------------------------------- render maps */

  private resolveEntryPresentation(collection: Collection, defs: CollectionFieldDef[], row: CollectionEntry): ResolvedCollectionEntry {
    const settings = (collection.settings ?? {}) as CollectionSettings;
    const data = (row.publishedData ?? {}) as Record<string, unknown>;
    const pick = (key: string | undefined): string => {
      if (!key) return "";
      const value = data[key];
      return typeof value === "string" || typeof value === "number" ? String(value) : "";
    };
    const title =
      pick(settings.titleField) ||
      pick("title") ||
      pick(defs.find((def) => def.type === "text" || def.type === "textarea")?.fieldKey) ||
      row.slug;
    const excerptKey = settings.excerptField ?? defs.find((def) => def.type === "textarea")?.fieldKey;
    const excerpt = pick(excerptKey).slice(0, 280);
    const imageKey = settings.imageField ?? defs.find((def) => def.type === "image")?.fieldKey;
    const imageValue = pick(imageKey);
    return {
      id: row.id,
      slug: row.slug,
      title,
      excerpt,
      image: imageValue || null,
      publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
      publishedVersion: row.publishedVersion,
      sortOrder: row.sortOrder,
      data,
    };
  }

  /**
   * Render map for public pages AND the builder canvas: every collection with
   * its fields, settings and PUBLISHED entries only (drafts never leak).
   */
  async renderMap(siteId: string): Promise<Record<string, ResolvedCollection>> {
    const collections = await this.collections.find({ where: { siteId } });
    const map: Record<string, ResolvedCollection> = {};
    if (collections.length === 0) return map;
    const ids = collections.map((row) => row.id);
    const fieldRows = await this.fields.find({ where: { collectionId: In(ids) }, order: { sortOrder: "ASC", fieldKey: "ASC" } });
    const entryRows = await this.entries.find({
      where: { collectionId: In(ids), status: "published", deletedAt: IsNull() },
      order: { publishedAt: "DESC" },
    });
    const fieldsByCollection = new Map<string, CollectionFieldDef[]>();
    for (const field of fieldRows) {
      const list = fieldsByCollection.get(field.collectionId) ?? [];
      list.push(this.fieldToDef(field));
      fieldsByCollection.set(field.collectionId, list);
    }
    const entriesByCollection = new Map<string, CollectionEntry[]>();
    let capped = 0;
    for (const entry of entryRows) {
      const list = entriesByCollection.get(entry.collectionId) ?? [];
      if (list.length < MAX_ENTRIES_IN_MAP) list.push(entry);
      else capped += 1;
      entriesByCollection.set(entry.collectionId, list);
    }
    void capped;
    for (const collection of collections) {
      const defs = fieldsByCollection.get(collection.id) ?? [];
      map[collection.id] = {
        id: collection.id,
        slug: collection.slug,
        name: collection.name,
        description: collection.description,
        hasRoutes: collection.hasRoutes,
        settings: (collection.settings ?? {}) as CollectionSettings,
        fields: defs,
        entries: (entriesByCollection.get(collection.id) ?? []).map((row) => this.resolveEntryPresentation(collection, defs, row)),
      };
    }
    return map;
  }

  /** Resolve a single entry for a dynamic detail route (published only). */
  async resolveRouteEntry(
    siteId: string,
    collectionSlug: string,
    entrySlug: string,
  ): Promise<{ collection: ResolvedCollection; entry: ResolvedCollectionEntry } | null> {
    const collection = await this.collections.findOne({ where: { siteId, slug: collectionSlug, hasRoutes: true } });
    if (!collection) return null;
    const row = await this.entries.findOne({
      where: { collectionId: collection.id, slug: entrySlug, status: "published", deletedAt: IsNull() },
    });
    if (!row || !row.publishedData) return null;
    const map = await this.renderMap(siteId);
    const resolved = map[collection.id];
    const entry = resolved?.entries.find((item) => item.id === row.id);
    if (!resolved || !entry) return null;
    return { collection: resolved, entry };
  }
}