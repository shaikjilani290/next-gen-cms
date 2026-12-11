import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { In, IsNull, LessThanOrEqual, Repository } from "typeorm";
import { serverEnv } from "@yourcms/config";
import { AuditService } from "../platform/audit.service";
import { MailService } from "../mail/mail.service";
import { Form, FormRevision, FormSubmission, Page, PagePublication, SiteDocument } from "../entities";

export const FORM_FIELD_TYPES = [
  "text",
  "email",
  "phone",
  "number",
  "textarea",
  "select",
  "radio",
  "checkbox",
  "consent",
  "date",
  "time",
  "url",
  "hidden",
] as const;
export type FormFieldType = (typeof FORM_FIELD_TYPES)[number];

export const FORM_PATTERNS = ["none", "alphanumeric", "numeric", "postal", "phone"] as const;

/** Server-compiled, named validation patterns only — user regex never executes. */
const COMPILED_PATTERNS: Record<string, RegExp> = {
  alphanumeric: /^[a-zA-Z0-9]+$/,
  numeric: /^[0-9]+([.,][0-9]+)?$/,
  postal: /^[A-Za-z0-9][A-Za-z0-9 -]{2,15}$/,
  phone: /^\+?[0-9 ()\-.]{5,20}$/,
};

const FIELD_KEY_PATTERN = /^[a-z][a-z0-9_]{1,63}$/;
const MAX_REVISIONS = 100;
const MAX_FIELD_VALUE = 2000;
const MAX_TEXTAREA_VALUE = 5000;
const MAX_PAYLOAD_BYTES = 10_000;
/** In-memory submit rate limit per (form, IP) — Redis-backed in the perf phase (KI-12). */
const RATE_PER_MINUTE = 10;

export interface FormFieldDef {
  key: string;
  type: FormFieldType;
  label: string;
  required?: boolean;
  placeholder?: string;
  defaultValue?: string;
  helpText?: string;
  minLength?: number;
  maxLength?: number;
  min?: number;
  max?: number;
  options?: { label: string; value: string }[];
  pattern?: string;
  errorMessage?: string;
  width?: "full" | "half";
  consentLabel?: string;
  hiddenValue?: string;
}

export interface FormSettings {
  successMessage?: string;
  submitLabel?: string;
  redirectUrl?: string;
  notifications?: { enabled?: boolean; email?: string };
  retentionDays?: number;
  honeypotField?: string;
}

export interface PublicFormEntry {
  id: string;
  name: string;
  /** null when archived — the renderer shows a "no longer accepting" notice. */
  publicKey: string | null;
  fields: FormFieldDef[];
  settings: FormSettings;
  publishedVersion: number;
  disabled: boolean;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const URL_PATTERN = /^https?:\/\/[^\s]+$/i;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^\d{2}:\d{2}(:\d{2})?$/;

@Injectable()
export class FormsService {
  private readonly logger = new Logger(FormsService.name);
  /** key: `${publicKey}|${ip}` -> submission timestamps in the current window. */
  private readonly rateWindows = new Map<string, number[]>();

  constructor(
    @InjectRepository(Form) private readonly forms: Repository<Form>,
    @InjectRepository(FormRevision) private readonly revisions: Repository<FormRevision>,
    @InjectRepository(FormSubmission) private readonly submissions: Repository<FormSubmission>,
    @InjectRepository(Page) private readonly pages: Repository<Page>,
    @InjectRepository(PagePublication) private readonly publications: Repository<PagePublication>,
    @InjectRepository(SiteDocument) private readonly docs: Repository<SiteDocument>,
    private readonly audit: AuditService,
    private readonly mail: MailService,
  ) {}

  /* ------------------------------------------------------------ validation */

  /**
   * Validate a draft field list. Returns cleaned definitions or throws 400
   * with per-field details. Keys must be unique, pattern-conforming; option
   * lists belong to select/radio only; constraints are type-aware.
   */
  validateFields(input: unknown): FormFieldDef[] {
    if (!Array.isArray(input)) {
      throw new BadRequestException({ code: "INVALID_FIELDS", message: "Fields must be an array" });
    }
    if (input.length > 60) {
      throw new BadRequestException({ code: "INVALID_FIELDS", message: "A form may define at most 60 fields" });
    }
    const seen = new Set<string>();
    const cleaned: FormFieldDef[] = [];
    for (const [index, raw] of input.entries()) {
      const at = `fields[${index}]`;
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        throw new BadRequestException({ code: "INVALID_FIELDS", message: `${at}: each field must be an object` });
      }
      const field = raw as Record<string, unknown>;
      const key = typeof field.key === "string" ? field.key.trim() : "";
      if (!FIELD_KEY_PATTERN.test(key)) {
        throw new BadRequestException({
          code: "INVALID_FIELDS",
          message: `${at}.key: use lowercase letters, digits and underscores, starting with a letter (2-64 chars)`,
        });
      }
      if (seen.has(key)) {
        throw new BadRequestException({ code: "INVALID_FIELDS", message: `${at}.key: duplicate field key "${key}"` });
      }
      seen.add(key);
      const type = String(field.type ?? "");
      if (!(FORM_FIELD_TYPES as readonly string[]).includes(type)) {
        throw new BadRequestException({ code: "INVALID_FIELDS", message: `${at}.type: unsupported field type "${type.slice(0, 40)}"` });
      }
      const label = typeof field.label === "string" ? field.label.trim() : "";
      if (label.length < 1 || label.length > 160) {
        throw new BadRequestException({ code: "INVALID_FIELDS", message: `${at}.label: required, 1-160 characters` });
      }
      const def: FormFieldDef = { key, type: type as FormFieldType, label, required: field.required === true };
      const optional = (name: string, max: number): string | undefined => {
        const value = field[name];
        if (value === undefined || value === null || value === "") return undefined;
        if (typeof value !== "string") throw new BadRequestException({ code: "INVALID_FIELDS", message: `${at}.${name}: must be a string` });
        if (value.length > max) throw new BadRequestException({ code: "INVALID_FIELDS", message: `${at}.${name}: max ${max} characters` });
        return value;
      };
      def.placeholder = optional("placeholder", 160);
      def.defaultValue = optional("defaultValue", 500);
      def.helpText = optional("helpText", 500);
      def.errorMessage = optional("errorMessage", 200);
      if (def.errorMessage === undefined) delete def.errorMessage;
      if (def.placeholder === undefined) delete def.placeholder;
      if (def.defaultValue === undefined) delete def.defaultValue;
      if (def.helpText === undefined) delete def.helpText;

      const isTextual = ["text", "email", "phone", "textarea", "url", "hidden"].includes(def.type);
      if (isTextual || def.type === "number") {
        const minLength = this.intInRange(field.minLength, at, "minLength", 0, 10000);
        const maxLength = this.intInRange(field.maxLength, at, "maxLength", 1, 10000);
        if (minLength !== undefined) def.minLength = minLength;
        if (maxLength !== undefined) def.maxLength = maxLength;
      }
      if (def.type === "number") {
        const min = this.numberInRange(field.min, at, "min", -1e12, 1e12);
        const max = this.numberInRange(field.max, at, "max", -1e12, 1e12);
        if (min !== undefined) def.min = min;
        if (max !== undefined) def.max = max;
        if (min !== undefined && max !== undefined && min > max) {
          throw new BadRequestException({ code: "INVALID_FIELDS", message: `${at}: min cannot exceed max` });
        }
      }
      if (def.type === "select" || def.type === "radio") {
        if (!Array.isArray(field.options) || field.options.length === 0) {
          throw new BadRequestException({ code: "INVALID_FIELDS", message: `${at}: ${def.type} fields need at least one option` });
        }
        if (field.options.length > 50) {
          throw new BadRequestException({ code: "INVALID_FIELDS", message: `${at}.options: at most 50 options` });
        }
        const optionValues = new Set<string>();
        def.options = field.options.map((option, optionIndex) => {
          const record = (option ?? {}) as Record<string, unknown>;
          const optionLabel = typeof record.label === "string" ? record.label.trim() : "";
          const optionValue = typeof record.value === "string" ? record.value.trim() : optionLabel;
          if (optionLabel.length < 1 || optionLabel.length > 160) {
            throw new BadRequestException({ code: "INVALID_FIELDS", message: `${at}.options[${optionIndex}].label: 1-160 characters` });
          }
          if (optionValue.length < 1 || optionValue.length > 160) {
            throw new BadRequestException({ code: "INVALID_FIELDS", message: `${at}.options[${optionIndex}].value: 1-160 characters` });
          }
          if (optionValues.has(optionValue)) {
            throw new BadRequestException({ code: "INVALID_FIELDS", message: `${at}.options[${optionIndex}]: duplicate value "${optionValue.slice(0, 40)}"` });
          }
          optionValues.add(optionValue);
          return { label: optionLabel, value: optionValue };
        });
      } else if (field.options !== undefined) {
        throw new BadRequestException({ code: "INVALID_FIELDS", message: `${at}.options: only select/radio fields accept options` });
      }
      if (field.pattern !== undefined && field.pattern !== null && field.pattern !== "") {
        const pattern = String(field.pattern);
        if (!(FORM_PATTERNS as readonly string[]).includes(pattern)) {
          throw new BadRequestException({
            code: "INVALID_FIELDS",
            message: `${at}.pattern: choose a named pattern (${FORM_PATTERNS.join(", ")}) — custom regex is not accepted`,
          });
        }
        if (pattern !== "none") def.pattern = pattern;
      }
      if (field.width === "half" || field.width === "full") def.width = field.width;
      if (def.type === "consent") {
        const consentLabel = optional("consentLabel", 160);
        if (consentLabel) def.consentLabel = consentLabel;
      }
      if (def.type === "hidden") {
        const hiddenValue = optional("hiddenValue", 200);
        def.hiddenValue = hiddenValue ?? "";
      }
      cleaned.push(def);
    }
    return cleaned;
  }

  private intInRange(value: unknown, at: string, name: string, min: number, max: number): number | undefined {
    if (value === undefined || value === null || value === "") return undefined;
    const parsed = typeof value === "number" ? value : Number(value);
    if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
      throw new BadRequestException({ code: "INVALID_FIELDS", message: `${at}.${name}: integer ${min}-${max}` });
    }
    return parsed;
  }

  private numberInRange(value: unknown, at: string, name: string, min: number, max: number): number | undefined {
    if (value === undefined || value === null || value === "") return undefined;
    const parsed = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
      throw new BadRequestException({ code: "INVALID_FIELDS", message: `${at}.${name}: number ${min}-${max}` });
    }
    return parsed;
  }

  /** Validate + clean form settings. The honeypot name is server-managed. */
  validateSettings(input: unknown, existing?: FormSettings | null): FormSettings {
    const raw = (input && typeof input === "object" && !Array.isArray(input) ? input : {}) as Record<string, unknown>;
    const settings: FormSettings = {};
    const text = (name: string, max: number): string | undefined => {
      const value = raw[name];
      if (value === undefined || value === null || value === "") return undefined;
      if (typeof value !== "string") throw new BadRequestException({ code: "INVALID_SETTINGS", message: `settings.${name}: must be a string` });
      if (value.length > max) throw new BadRequestException({ code: "INVALID_SETTINGS", message: `settings.${name}: max ${max} characters` });
      return value;
    };
    const successMessage = text("successMessage", 500);
    if (successMessage) settings.successMessage = successMessage;
    const submitLabel = text("submitLabel", 60);
    if (submitLabel) settings.submitLabel = submitLabel;
    const redirectUrl = text("redirectUrl", 500);
    if (redirectUrl !== undefined) {
      // Safe destinations only: relative paths (never protocol-relative, never
      // script schemes). Open redirects are a phishing vector.
      if (redirectUrl && !/^\/(?!\/)/.test(redirectUrl)) {
        throw new BadRequestException({
          code: "INVALID_SETTINGS",
          message: "settings.redirectUrl: must be a relative path starting with / (external redirects are not allowed)",
        });
      }
      settings.redirectUrl = redirectUrl || undefined;
    }
    if (raw.notifications !== undefined && raw.notifications !== null) {
      const notifications = raw.notifications as Record<string, unknown>;
      if (typeof notifications !== "object" || Array.isArray(notifications)) {
        throw new BadRequestException({ code: "INVALID_SETTINGS", message: "settings.notifications: must be an object" });
      }
      const email = typeof notifications.email === "string" ? notifications.email.trim() : "";
      if (email && (email.length > 200 || !EMAIL_PATTERN.test(email))) {
        throw new BadRequestException({ code: "INVALID_SETTINGS", message: "settings.notifications.email: invalid address" });
      }
      settings.notifications = { enabled: notifications.enabled === true, email: email || undefined };
    }
    if (raw.retentionDays !== undefined && raw.retentionDays !== null && raw.retentionDays !== "") {
      const days = this.numberInRange(raw.retentionDays, "settings", "retentionDays", 1, 3650);
      if (days !== undefined) settings.retentionDays = days;
    }
    // Honeypot is server-generated; carry the existing one forward, never accept client input.
    const honeypot = typeof existing?.honeypotField === "string" && existing.honeypotField ? existing.honeypotField : undefined;
    if (honeypot) settings.honeypotField = honeypot;
    return settings;
  }

  /* ----------------------------------------------------------------- CRUD */

  private async findOrThrow(siteId: string, formId: string): Promise<Form> {
    const found = await this.forms.findOne({ where: { id: formId, siteId } });
    if (!found) throw new NotFoundException({ code: "FORM_NOT_FOUND", message: "Form not found" });
    return found;
  }

  private generatePublicKey(): string {
    return randomBytes(18).toString("base64url");
  }

  private generateHoneypot(): string {
    return `yc_hp_${randomBytes(4).toString("hex")}`;
  }

  async list(siteId: string, query: { search?: string; status?: string; page?: number; pageSize?: number } = {}) {
    const qb = this.forms.createQueryBuilder("form").where("form.siteId = :siteId", { siteId });
    if (query.search?.trim()) {
      qb.andWhere("(form.name LIKE :like)", { like: `%${query.search.trim().slice(0, 80)}%` });
    }
    if (query.status && ["draft", "published", "archived"].includes(query.status)) {
      qb.andWhere("form.status = :status", { status: query.status });
    }
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 24));
    qb.orderBy("form.updatedAt", "DESC").skip((page - 1) * pageSize).take(pageSize);
    const [rows, total] = await qb.getManyAndCount();
    return {
      items: rows.map((row) => this.toSummary(row)),
      meta: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    };
  }

  private toSummary(row: Form) {
    const fields = Array.isArray(row.fields) ? (row.fields as FormFieldDef[]) : [];
    const publishedFields = Array.isArray(row.publishedFields) ? (row.publishedFields as FormFieldDef[]) : null;
    return {
      id: row.id,
      name: row.name,
      status: row.status,
      draftVersion: row.draftVersion,
      publishedVersion: row.publishedVersion,
      fieldCount: fields.length,
      submissionCount: row.submissionCount,
      retentionDays: row.retentionDays,
      hasUnpublishedChanges:
        row.status === "published" && JSON.stringify(row.fields ?? null) !== JSON.stringify(row.publishedFields ?? null),
      publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async get(siteId: string, formId: string) {
    const row = await this.findOrThrow(siteId, formId);
    return {
      ...this.toSummary(row),
      publicKey: row.status === "published" ? row.publicKey : null,
      fields: (row.fields ?? []) as FormFieldDef[],
      publishedFields: (row.publishedFields ?? null) as FormFieldDef[] | null,
      settings: (row.settings ?? {}) as FormSettings,
    };
  }

  async create(
    site: { id: string; organizationId: string | null },
    input: { name?: string; fields?: unknown; settings?: unknown },
    actorUserId: string,
  ): Promise<Form> {
    const name = String(input.name ?? "").trim();
    if (name.length < 2 || name.length > 160) {
      throw new BadRequestException({ code: "INVALID_FORM_NAME", message: "Form name must be 2-160 characters" });
    }
    const fields = this.validateFields(input.fields ?? []);
    const settings = this.validateSettings(input.settings, { honeypotField: this.generateHoneypot() });
    let publicKey = this.generatePublicKey();
    // Practically unguessable; retry once on the (astronomically unlikely) collision.
    const collision = await this.forms.findOne({ where: { siteId: site.id, publicKey } });
    if (collision) publicKey = this.generatePublicKey();

    const row = await this.forms.save(
      this.forms.create({
        id: randomUUID(),
        siteId: site.id,
        name,
        publicKey,
        settings: settings as Record<string, unknown>,
        isActive: false,
        retentionDays: settings.retentionDays ?? 365,
        submissionCount: 0,
        status: "draft",
        fields,
        publishedFields: null,
        draftVersion: 1,
        publishedVersion: 0,
        publishedAt: null,
        updatedByUserId: actorUserId,
      }),
    );
    await this.snapshot(row, { fields, settings }, "create", actorUserId, null);
    await this.audit.record({
      action: "form.created",
      actorUserId,
      organizationId: site.organizationId,
      siteId: site.id,
      resourceType: "form",
      resourceId: row.id,
      metadata: { name: row.name, fields: fields.length },
    });
    return row;
  }

  async update(
    site: { id: string; organizationId: string | null },
    formId: string,
    input: { name?: string; fields?: unknown; settings?: unknown; retentionDays?: number; expectedVersion?: number },
    actorUserId: string,
  ): Promise<Form> {
    const row = await this.findOrThrow(site.id, formId);
    if (input.expectedVersion !== undefined && input.expectedVersion !== row.draftVersion) {
      throw new ConflictException({
        code: "VERSION_CONFLICT",
        message: "This form changed since you opened it. Reload to get the latest draft.",
        details: { expected: input.expectedVersion, actual: row.draftVersion },
      });
    }
    let fieldsChanged = false;
    if (input.fields !== undefined) {
      row.fields = this.validateFields(input.fields);
      fieldsChanged = true;
    }
    if (input.name !== undefined) {
      const name = String(input.name).trim();
      if (name.length < 2 || name.length > 160) {
        throw new BadRequestException({ code: "INVALID_FORM_NAME", message: "Form name must be 2-160 characters" });
      }
      row.name = name;
    }
    if (input.settings !== undefined) {
      const existing = (row.settings ?? {}) as FormSettings;
      const merged = this.validateSettings(input.settings, existing);
      if (!merged.honeypotField && existing.honeypotField) merged.honeypotField = existing.honeypotField;
      row.settings = merged as Record<string, unknown>;
      fieldsChanged = true;
    }
    if (input.retentionDays !== undefined) {
      row.retentionDays = this.numberInRange(input.retentionDays, "input", "retentionDays", 1, 3650) ?? row.retentionDays;
    }
    row.draftVersion += 1;
    row.updatedByUserId = actorUserId;
    const saved = await this.forms.save(row);
    if (fieldsChanged) {
      await this.snapshot(saved, { fields: saved.fields, settings: saved.settings }, "update", actorUserId, null);
    }
    await this.audit.record({
      action: "form.updated",
      actorUserId,
      organizationId: site.organizationId,
      siteId: site.id,
      resourceType: "form",
      resourceId: saved.id,
      metadata: { draftVersion: saved.draftVersion, fieldsChanged },
    });
    return saved;
  }

  async publish(
    site: { id: string; organizationId: string | null },
    formId: string,
    actorUserId: string,
    expectedVersion?: number,
  ): Promise<Form> {
    const row = await this.findOrThrow(site.id, formId);
    if (row.status === "archived") {
      throw new BadRequestException({ code: "FORM_ARCHIVED", message: "Unarchive the form before publishing" });
    }
    if (expectedVersion !== undefined && expectedVersion !== row.draftVersion) {
      throw new ConflictException({
        code: "VERSION_CONFLICT",
        message: "The draft changed since you opened it. Reload before publishing.",
        details: { expected: expectedVersion, actual: row.draftVersion },
      });
    }
    const fields = Array.isArray(row.fields) ? (row.fields as FormFieldDef[]) : [];
    if (fields.length === 0) {
      throw new BadRequestException({ code: "FORM_EMPTY", message: "Add at least one field before publishing" });
    }
    row.publishedFields = fields;
    row.publishedVersion += 1;
    row.publishedAt = new Date();
    row.status = "published";
    row.isActive = true;
    row.updatedByUserId = actorUserId;
    const saved = await this.forms.save(row);
    await this.snapshot(saved, { fields, settings: saved.settings }, "publish", actorUserId, null);
    await this.audit.record({
      action: "form.published",
      actorUserId,
      organizationId: site.organizationId,
      siteId: site.id,
      resourceType: "form",
      resourceId: saved.id,
      metadata: { publishedVersion: saved.publishedVersion },
    });
    return saved;
  }

  async setStatus(
    site: { id: string; organizationId: string | null },
    formId: string,
    status: "archived" | "draft" | "published",
    actorUserId: string,
  ): Promise<Form> {
    const row = await this.findOrThrow(site.id, formId);
    if (status === "archived") {
      row.status = "archived";
      row.isActive = false;
    } else if (status === "draft" && row.status === "archived") {
      row.status = row.publishedFields ? "published" : "draft";
      row.isActive = row.status === "published";
    } else if (status === "published") {
      return this.publish(site, formId, actorUserId, row.draftVersion);
    } else {
      throw new BadRequestException({ code: "INVALID_STATUS", message: `Cannot transition to ${status}` });
    }
    row.updatedByUserId = actorUserId;
    const saved = await this.forms.save(row);
    await this.audit.record({
      action: saved.status === "archived" ? "form.archived" : "form.unarchived",
      actorUserId,
      organizationId: site.organizationId,
      siteId: site.id,
      resourceType: "form",
      resourceId: saved.id,
      metadata: { status: saved.status },
    });
    return saved;
  }

  async duplicate(
    site: { id: string; organizationId: string | null },
    formId: string,
    actorUserId: string,
  ): Promise<Form> {
    const row = await this.findOrThrow(site.id, formId);
    const copy = await this.forms.save(
      this.forms.create({
        id: randomUUID(),
        siteId: site.id,
        name: `${row.name} (copy)`.slice(0, 160),
        publicKey: this.generatePublicKey(),
        settings: row.settings,
        isActive: false,
        retentionDays: row.retentionDays,
        submissionCount: 0,
        status: "draft",
        fields: row.fields,
        publishedFields: null,
        draftVersion: 1,
        publishedVersion: 0,
        publishedAt: null,
        updatedByUserId: actorUserId,
      }),
    );
    await this.snapshot(copy, { fields: copy.fields, settings: copy.settings }, "create", actorUserId, `duplicated from ${row.name}`);
    await this.audit.record({
      action: "form.duplicated",
      actorUserId,
      organizationId: site.organizationId,
      siteId: site.id,
      resourceType: "form",
      resourceId: copy.id,
      metadata: { sourceId: row.id },
    });
    return copy;
  }

  /** Hard delete — refused while submissions or page/document references exist. */
  async remove(site: { id: string; organizationId: string | null }, formId: string, actorUserId: string): Promise<void> {
    const row = await this.findOrThrow(site.id, formId);
    const submissionCount = await this.submissions.count({ where: { formId: row.id } });
    const references = await this.findReferences(site.id, row.id);
    if (submissionCount > 0 || references.length > 0) {
      throw new ConflictException({
        code: "FORM_IN_USE",
        message:
          submissionCount > 0
            ? `Form has ${submissionCount} submission(s) — archive it instead of deleting`
            : `Form is referenced in ${references.length} place(s) — remove those first`,
        details: { submissionCount, references },
      });
    }
    const stale = await this.revisions.find({ where: { formId: row.id }, select: ["id"] });
    if (stale.length > 0) await this.revisions.delete(stale.map((revision) => revision.id));
    await this.forms.delete(row.id);
    await this.audit.record({
      action: "form.deleted",
      actorUserId,
      organizationId: site.organizationId,
      siteId: site.id,
      resourceType: "form",
      resourceId: row.id,
      metadata: { name: row.name },
    });
  }

  /** Where a form is referenced: page drafts, active publications, header/footer docs. */
  async findReferences(siteId: string, formId: string): Promise<{ type: string; id: string; name: string }[]> {
    const references: { type: string; id: string; name: string }[] = [];
    const usesForm = (blocks: unknown): boolean => {
      if (!Array.isArray(blocks)) return false;
      for (const block of blocks as { type?: string; props?: { formId?: unknown }; children?: unknown }[]) {
        if (block?.type === "form" && typeof block.props?.formId === "string" && block.props.formId === formId) return true;
        if (usesForm(block?.children)) return true;
      }
      return false;
    };
    const pages = await this.pages.find({ where: { siteId, deletedAt: IsNull() }, select: ["id", "slug", "title", "content"] });
    for (const page of pages) {
      if (usesForm((page.content as { blocks?: unknown } | null)?.blocks)) {
        references.push({ type: "page", id: page.id, name: `${page.title} (${page.slug})` });
      }
    }
    const publications = await this.publications.find({ where: { siteId, isActive: true }, select: ["pageId", "content"] });
    const titles = new Map(pages.map((page) => [page.id, page.title]));
    for (const publication of publications) {
      if (usesForm((publication.content as { blocks?: unknown } | null)?.blocks)) {
        references.push({ type: "publication", id: publication.pageId, name: titles.get(publication.pageId) ?? "Published page" });
      }
    }
    const docs = await this.docs.find({ where: { siteId, kind: In(["header", "footer"]) }, select: ["id", "kind", "draft", "published"] });
    for (const doc of docs) {
      if (usesForm((doc.draft as { blocks?: unknown } | null)?.blocks) || usesForm((doc.published as { blocks?: unknown } | null)?.blocks)) {
        references.push({ type: "document", id: doc.id, name: `${doc.kind} slot` });
      }
    }
    return references;
  }

  /* ----------------------------------------------------------- revisions */

  private async snapshot(row: Form, content: unknown, changeKind: string, actorUserId: string | null, label: string | null): Promise<void> {
    const latest = await this.revisions.findOne({ where: { formId: row.id }, order: { revisionNumber: "DESC" } });
    const revision = await this.revisions.save(
      this.revisions.create({
        id: randomUUID(),
        formId: row.id,
        revisionNumber: (latest?.revisionNumber ?? 0) + 1,
        content: content as Record<string, unknown>,
        label,
        changeKind,
        createdByUserId: actorUserId,
      }),
    );
    const cutoff = revision.revisionNumber - MAX_REVISIONS;
    if (cutoff > 0) {
      const excess = await this.revisions.find({ where: { formId: row.id, revisionNumber: LessThanOrEqual(cutoff) }, select: ["id"] });
      if (excess.length > 0) await this.revisions.delete(excess.map((entry) => entry.id));
    }
  }

  async listRevisions(siteId: string, formId: string) {
    await this.findOrThrow(siteId, formId);
    const rows = await this.revisions.find({ where: { formId }, order: { revisionNumber: "DESC" }, take: MAX_REVISIONS });
    return { items: rows.map((row) => ({ ...row, content: undefined })) };
  }

  async getRevision(siteId: string, formId: string, revisionId: string) {
    await this.findOrThrow(siteId, formId);
    const found = await this.revisions.findOne({ where: { id: revisionId, formId } });
    if (!found) throw new NotFoundException({ code: "REVISION_NOT_FOUND", message: "Revision not found" });
    return found;
  }

  async restoreRevision(
    site: { id: string; organizationId: string | null },
    formId: string,
    revisionId: string,
    actorUserId: string,
  ): Promise<Form> {
    const revision = await this.getRevision(site.id, formId, revisionId);
    const row = await this.findOrThrow(site.id, formId);
    const content = (revision.content ?? {}) as { fields?: unknown; settings?: unknown };
    if (!Array.isArray(content.fields)) {
      throw new BadRequestException({ code: "INVALID_REVISION", message: "Revision content is malformed" });
    }
    row.fields = this.validateFields(content.fields);
    if (content.settings && typeof content.settings === "object") {
      const existing = (row.settings ?? {}) as FormSettings;
      const merged = this.validateSettings(content.settings, existing);
      if (!merged.honeypotField && existing.honeypotField) merged.honeypotField = existing.honeypotField;
      row.settings = merged as Record<string, unknown>;
    }
    row.draftVersion += 1;
    row.updatedByUserId = actorUserId;
    const saved = await this.forms.save(row);
    await this.snapshot(saved, { fields: saved.fields, settings: saved.settings }, "restore", actorUserId, `restored #${revision.revisionNumber}`);
    await this.audit.record({
      action: "form.revision_restored",
      actorUserId,
      organizationId: site.organizationId,
      siteId: site.id,
      resourceType: "form",
      resourceId: saved.id,
      metadata: { revisionNumber: revision.revisionNumber },
    });
    return saved;
  }

  /* ------------------------------------------------------- public maps */

  /**
   * Render map for public output AND the builder canvas: every form with a
   * published snapshot. Archived forms stay visible (disabled notice, no
   * submissions) so published pages degrade gracefully.
   */
  async renderMap(siteId: string): Promise<Record<string, PublicFormEntry>> {
    const rows = await this.forms.find({
      where: { siteId },
      select: ["id", "name", "publicKey", "status", "publishedFields", "settings", "publishedVersion"],
    });
    const map: Record<string, PublicFormEntry> = {};
    for (const row of rows) {
      if (!Array.isArray(row.publishedFields)) continue;
      const archived = row.status === "archived";
      map[row.id] = {
        id: row.id,
        name: row.name,
        publicKey: archived ? null : row.publicKey,
        fields: row.publishedFields as FormFieldDef[],
        settings: (row.settings ?? {}) as FormSettings,
        publishedVersion: row.publishedVersion,
        disabled: archived,
      };
    }
    return map;
  }

  /** id -> name for every non-archived form (builder placeholder labels). */
  async formNames(siteId: string): Promise<Record<string, string>> {
    const rows = await this.forms.find({ where: { siteId, status: "published" }, select: ["id", "name", "status"] });
    const names: Record<string, string> = {};
    for (const row of rows) names[row.id] = row.name;
    return names;
  }

  /* -------------------------------------------------------- submissions */

  async listSubmissions(
    siteId: string,
    formId: string,
    query: { status?: string; search?: string; page?: number; pageSize?: number } = {},
  ) {
    await this.findOrThrow(siteId, formId);
    const qb = this.submissions.createQueryBuilder("s").where("s.formId = :formId", { formId });
    if (query.status && ["new", "read", "replied", "spam", "archived"].includes(query.status)) {
      qb.andWhere("s.status = :status", { status: query.status });
    }
    if (query.search?.trim()) {
      qb.andWhere("CAST(s.data AS CHAR) LIKE :like", { like: `%${query.search.trim().slice(0, 80)}%` });
    }
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 25));
    qb.orderBy("s.createdAt", "DESC").skip((page - 1) * pageSize).take(pageSize);
    const [rows, total] = await qb.getManyAndCount();
    return {
      items: rows.map((row) => ({
        id: row.id,
        status: row.status,
        spamScore: row.spamScore,
        data: row.data,
        referrer: row.referrer,
        createdAt: row.createdAt.toISOString(),
        readAt: row.readAt ? row.readAt.toISOString() : null,
      })),
      meta: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    };
  }

  async getSubmission(siteId: string, formId: string, submissionId: string) {
    await this.findOrThrow(siteId, formId);
    const found = await this.submissions.findOne({ where: { id: submissionId, formId, siteId } });
    if (!found) throw new NotFoundException({ code: "SUBMISSION_NOT_FOUND", message: "Submission not found" });
    return {
      id: found.id,
      status: found.status,
      spamScore: found.spamScore,
      data: found.data,
      referrer: found.referrer,
      userAgent: found.userAgent,
      ipHashPrefix: found.ipHash ? found.ipHash.slice(0, 12) : null,
      createdAt: found.createdAt.toISOString(),
      readAt: found.readAt ? found.readAt.toISOString() : null,
    };
  }

  async updateSubmissionStatus(
    site: { id: string; organizationId: string | null },
    formId: string,
    submissionId: string,
    status: string,
    actorUserId: string,
  ) {
    if (!["new", "read", "replied", "spam", "archived"].includes(status)) {
      throw new BadRequestException({ code: "INVALID_STATUS", message: `Unknown submission status "${status.slice(0, 20)}"` });
    }
    await this.findOrThrow(site.id, formId);
    const found = await this.submissions.findOne({ where: { id: submissionId, formId, siteId: site.id } });
    if (!found) throw new NotFoundException({ code: "SUBMISSION_NOT_FOUND", message: "Submission not found" });
    found.status = status as FormSubmission["status"];
    if (status === "read" && !found.readAt) found.readAt = new Date();
    await this.submissions.save(found);
    await this.audit.record({
      action: "form.submission_status",
      actorUserId,
      organizationId: site.organizationId,
      siteId: site.id,
      resourceType: "form",
      resourceId: formId,
      metadata: { submissionId, status },
    });
    return { id: found.id, status: found.status };
  }

  async deleteSubmission(
    site: { id: string; organizationId: string | null },
    formId: string,
    submissionId: string,
    actorUserId: string,
  ): Promise<void> {
    await this.findOrThrow(site.id, formId);
    const found = await this.submissions.findOne({ where: { id: submissionId, formId, siteId: site.id } });
    if (!found) throw new NotFoundException({ code: "SUBMISSION_NOT_FOUND", message: "Submission not found" });
    await this.submissions.delete(found.id);
    await this.audit.record({
      action: "form.submission_deleted",
      actorUserId,
      organizationId: site.organizationId,
      siteId: site.id,
      resourceType: "form",
      resourceId: formId,
      metadata: { submissionId },
    });
  }

  async bulkSubmissions(
    site: { id: string; organizationId: string | null },
    formId: string,
    body: { ids?: string[]; action?: string; status?: string },
    actorUserId: string,
  ) {
    await this.findOrThrow(site.id, formId);
    const ids = Array.isArray(body.ids) ? body.ids.slice(0, 500) : [];
    if (ids.length === 0) throw new BadRequestException({ code: "INVALID_BULK", message: "Provide submission ids" });
    const action = String(body.action ?? "");
    if (action === "delete") {
      const rows = await this.submissions.find({ where: { id: In(ids), formId, siteId: site.id }, select: ["id"] });
      await this.submissions.delete(rows.map((row) => row.id));
      await this.audit.record({
        action: "form.submissions_deleted",
        actorUserId,
        organizationId: site.organizationId,
        siteId: site.id,
        resourceType: "form",
        resourceId: formId,
        metadata: { count: rows.length },
      });
      return { deleted: rows.length };
    }
    if (action === "status") {
      const status = String(body.status ?? "");
      if (!["new", "read", "replied", "spam", "archived"].includes(status)) {
        throw new BadRequestException({ code: "INVALID_STATUS", message: "Unknown target status" });
      }
      const rows = await this.submissions.find({ where: { id: In(ids), formId, siteId: site.id } });
      for (const row of rows) {
        row.status = status as FormSubmission["status"];
        if (status === "read" && !row.readAt) row.readAt = new Date();
      }
      await this.submissions.save(rows);
      await this.audit.record({
        action: "form.submissions_bulk_status",
        actorUserId,
        organizationId: site.organizationId,
        siteId: site.id,
        resourceType: "form",
        resourceId: formId,
        metadata: { count: rows.length, status },
      });
      return { updated: rows.length };
    }
    throw new BadRequestException({ code: "INVALID_BULK", message: "Bulk action must be delete or status" });
  }

  /**
   * CSV export with spreadsheet formula-injection protection: any cell whose
   * text starts with =, +, -, @, tab or CR is prefixed with an apostrophe so
   * Excel/Sheets/Numbers cannot execute it. RFC4180 quoting throughout.
   */
  async exportSubmissionsCsv(siteId: string, formId: string, status?: string): Promise<string> {
    const form = await this.findOrThrow(siteId, formId);
    const publishedFields = Array.isArray(form.publishedFields) ? (form.publishedFields as FormFieldDef[]) : [];
    const fieldKeys = publishedFields.map((field) => field.key);
    const query = status && ["new", "read", "replied", "spam", "archived"].includes(status) ? { status } : {};
    const rows = await this.submissions.find({ where: { formId, siteId, ...(query.status ? { status: query.status as never } : {}) }, order: { createdAt: "DESC" }, take: 10000 });
    const header = ["Received", "Status", ...fieldKeys];
    const lines = [header.map((cell) => this.csvCell(cell)).join(",")];
    for (const row of rows) {
      const data = (row.data ?? {}) as Record<string, unknown>;
      const cells = [row.createdAt.toISOString(), row.status];
      for (const key of fieldKeys) {
        const value = data[key];
        cells.push(value === undefined || value === null ? "" : String(value));
      }
      lines.push(cells.map((cell) => this.csvCell(cell)).join(","));
    }
    return lines.join("\r\n") + "\r\n";
  }

  private csvCell(value: string): string {
    let cell = String(value ?? "").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "");
    if (/^[=+\-@\t\r]/.test(cell)) cell = `'${cell}`;
    if (/[",\r\n]/.test(cell)) cell = `"${cell.replace(/"/g, '""')}"`;
    return cell;
  }

  /* ------------------------------------------------- public submission */

  /** Resolve a PUBLISHED form by its unguessable public key (404 otherwise). */
  async resolveForSubmit(publicKey: string): Promise<Form> {
    if (!publicKey || publicKey.length > 48) throw new NotFoundException({ code: "FORM_NOT_FOUND", message: "Form not found" });
    const form = await this.forms.findOne({ where: { publicKey, status: "published" } });
    if (!form || !Array.isArray(form.publishedFields)) {
      throw new NotFoundException({ code: "FORM_NOT_FOUND", message: "Form not found" });
    }
    return form;
  }

  checkRateLimit(publicKey: string, ip: string): { allowed: boolean; retryAfterSeconds: number } {
    const key = `${publicKey}|${ip}`;
    const now = Date.now();
    const window = (this.rateWindows.get(key) ?? []).filter((timestamp) => now - timestamp < 60_000);
    if (window.length >= RATE_PER_MINUTE) {
      const retryAfter = Math.max(1, Math.ceil((60_000 - (now - window[0])) / 1000));
      this.rateWindows.set(key, window);
      this.pruneRateWindows(now);
      return { allowed: false, retryAfterSeconds: retryAfter };
    }
    window.push(now);
    this.rateWindows.set(key, window);
    this.pruneRateWindows(now);
    return { allowed: true, retryAfterSeconds: 0 };
  }

  private pruneRateWindows(now: number): void {
    if (this.rateWindows.size < 500) return;
    for (const [key, window] of this.rateWindows) {
      const fresh = window.filter((timestamp) => now - timestamp < 60_000);
      if (fresh.length === 0) this.rateWindows.delete(key);
      else this.rateWindows.set(key, fresh);
    }
  }

  /**
   * Validate a submission payload against the PUBLISHED field definitions —
   * never against anything the client sent. Returns sanitized data or throws
   * 400 with per-field errors (rendered inline by the trusted runtime).
   */
  validateSubmission(form: Form, payload: Record<string, unknown>): { data: Record<string, unknown>; honeypotTripped: boolean } {
    const fields = form.publishedFields as FormFieldDef[];
    const settings = (form.settings ?? {}) as FormSettings;
    const honeypotField = typeof settings.honeypotField === "string" ? settings.honeypotField : "";
    const errors: { key: string; message: string }[] = [];
    const data: Record<string, unknown> = {};
    let honeypotTripped = false;

    for (const field of fields) {
      if (field.type === "hidden") {
        // Managed hidden fields carry server-side context (source page,
        // campaign). Accept the submitted value (capped) or fall back to the
        // definition's hiddenValue.
        const rawHidden = payload[field.key];
        const hiddenValue =
          typeof rawHidden === "string" && rawHidden.trim() !== ""
            ? this.sanitizeText(rawHidden).slice(0, 200)
            : (field.hiddenValue ?? "");
        data[field.key] = hiddenValue;
        continue;
      }
      const rawValue = payload[field.key];
      if (honeypotField && field.key === honeypotField) continue;
      const label = field.label;
      const fail = (message?: string) => {
        errors.push({ key: field.key, message: message || field.errorMessage || `${label}: invalid value` });
      };

      if (field.type === "checkbox" || field.type === "consent") {
        const checked = rawValue === true || rawValue === "true" || rawValue === "on" || rawValue === "1";
        if (field.required && !checked) fail(`${label} is required`);
        data[field.key] = checked;
        if (field.type === "consent" && checked) data.__consentAt = new Date().toISOString();
        continue;
      }

      const value = typeof rawValue === "string" ? this.sanitizeText(rawValue) : rawValue === undefined || rawValue === null ? "" : String(rawValue);
      const trimmed = typeof value === "string" ? value.trim() : value;

      if (trimmed === "" || (typeof trimmed === "string" && trimmed.length === 0)) {
        if (field.required) fail(`${label} is required`);
        else if (field.defaultValue) data[field.key] = field.defaultValue;
        continue;
      }

      const cap = field.type === "textarea" ? MAX_TEXTAREA_VALUE : field.maxLength ?? MAX_FIELD_VALUE;
      if (typeof trimmed === "string" && trimmed.length > cap) {
        fail(`${label} must be at most ${cap} characters`);
        continue;
      }
      if (typeof trimmed === "string" && field.minLength !== undefined && trimmed.length < field.minLength) {
        fail(`${label} must be at least ${field.minLength} characters`);
        continue;
      }

      switch (field.type) {
        case "email":
          if (typeof trimmed !== "string" || !EMAIL_PATTERN.test(trimmed)) fail(`${label} must be a valid email address`);
          else data[field.key] = trimmed;
          break;
        case "url":
          if (typeof trimmed !== "string" || !URL_PATTERN.test(trimmed)) fail(`${label} must be a valid http(s) URL`);
          else data[field.key] = trimmed;
          break;
        case "phone":
          if (typeof trimmed !== "string" || !COMPILED_PATTERNS.phone.test(trimmed)) fail(`${label} must be a valid phone number`);
          else data[field.key] = trimmed;
          break;
        case "number": {
          const parsed = typeof trimmed === "number" ? trimmed : Number(trimmed);
          if (!Number.isFinite(parsed)) fail(`${label} must be a number`);
          else if (field.min !== undefined && parsed < field.min) fail(`${label} must be at least ${field.min}`);
          else if (field.max !== undefined && parsed > field.max) fail(`${label} must be at most ${field.max}`);
          else data[field.key] = parsed;
          break;
        }
        case "date":
          if (typeof trimmed !== "string" || !DATE_PATTERN.test(trimmed) || Number.isNaN(Date.parse(trimmed))) fail(`${label} must be a valid date`);
          else data[field.key] = trimmed;
          break;
        case "time":
          if (typeof trimmed !== "string" || !TIME_PATTERN.test(trimmed)) fail(`${label} must be a valid time`);
          else data[field.key] = trimmed;
          break;
        case "select":
        case "radio": {
          const allowed = new Set((field.options ?? []).map((option) => option.value));
          if (typeof trimmed !== "string" || !allowed.has(trimmed)) fail(`${label}: choose one of the available options`);
          else data[field.key] = trimmed;
          break;
        }
        default: {
          // text / textarea (+ pattern allowlist)
          if (field.pattern && field.pattern !== "none") {
            const compiled = COMPILED_PATTERNS[field.pattern];
            if (compiled && typeof trimmed === "string" && !compiled.test(trimmed)) {
              fail(field.errorMessage || `${label}: contains invalid characters`);
              continue;
            }
          }
          data[field.key] = trimmed;
        }
      }
    }

    // Honeypot: the hidden field must arrive EMPTY. Filled => bot.
    if (honeypotField) {
      const honeypotValue = payload[honeypotField];
      honeypotTripped = typeof honeypotValue === "string" ? honeypotValue.trim() !== "" : honeypotValue !== undefined && honeypotValue !== null && honeypotValue !== "";
    }

    if (errors.length > 0) {
      throw new BadRequestException({
        code: "VALIDATION_FAILED",
        message: "Please fix the highlighted fields.",
        details: { errors: errors.slice(0, 20) },
      });
    }
    return { data, honeypotTripped };
  }

  private sanitizeText(value: string): string {
    return value
      // eslint-disable-next-line no-control-regex
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "")
      .slice(0, MAX_TEXTAREA_VALUE);
  }

  /**
   * Record a validated submission. Honeypot trips mark the row as spam but
   * still return success to the client (bots learn nothing).
   */
  async recordSubmission(form: Form, data: Record<string, unknown>, context: { ip: string; referrer?: string | null; userAgent?: string | null; honeypotTripped: boolean }): Promise<FormSubmission> {
    const settings = (form.settings ?? {}) as FormSettings;
    const salt = serverEnv().auth.refreshSecret;
    const submission = await this.submissions.save(
      this.submissions.create({
        id: randomUUID(),
        siteId: form.siteId,
        formId: form.id,
        data,
        status: context.honeypotTripped ? "spam" : "new",
        ipHash: context.ip ? createHash("sha256").update(`${context.ip}|${salt}`).digest("hex") : null,
        referrer: this.sanitizeText(String(context.referrer ?? "")).slice(0, 255) || null,
        userAgent: this.sanitizeText(String(context.userAgent ?? "")).slice(0, 255) || null,
        spamScore: context.honeypotTripped ? "spam" : "clean",
      }),
    );
    form.submissionCount += 1;
    await this.forms.save(form);

    const notificationEmail = settings.notifications?.enabled ? settings.notifications.email : undefined;
    if (notificationEmail && !context.honeypotTripped) {
      const summary = Object.entries(data)
        .filter(([key]) => !key.startsWith("__"))
        .slice(0, 6)
        .map(([key, value]) => `${key}: ${String(value).slice(0, 120)}`)
        .join("\n");
      try {
        // Local dev adapter STORES the message (never claims external delivery).
        await this.mail.sendFormNotification(notificationEmail, form.name, summary || "(form submitted)");
      } catch (error) {
        this.logger.warn(`Form notification failed for form ${form.id}: ${String(error)}`);
      }
    }
    return submission;
  }

  maxPublishedVersion(map: Record<string, PublicFormEntry>): number {
    const versions = Object.values(map).map((entry) => entry.publishedVersion ?? 0);
    return versions.length > 0 ? Math.max(...versions) : 0;
  }
}