import { Column, Entity, Index, PrimaryColumn } from "typeorm";

/**
 * A site-owned form. Follows the ADR-018/020 versioning pattern: the draft
 * `fields` payload is edited independently of the `publishedFields` snapshot;
 * public submissions resolve ONLY published definitions (by `publicKey`).
 * The legacy normalized `form_fields` table is superseded by the JSON payload
 * and retained unused (KNOWN_ISSUES).
 */
@Index("uq_forms_site_key", ["siteId", "publicKey"], { unique: true })
@Entity({ name: "forms" })
export class Form {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_forms_site")
  @Column({ type: "char", length: 36 })
  siteId: string;

  @Column({ type: "varchar", length: 160 })
  name: string;

  /** Unguessable public identifier for the submission endpoint. */
  @Column({ type: "varchar", length: 48 })
  publicKey: string;

  @Column({ type: "json", nullable: true })
  settings: Record<string, unknown> | null;

  /** Legacy flag, mirrored from status (true unless archived). */
  @Column({ type: "boolean", default: true })
  isActive: boolean;

  @Column({ type: "int", default: 365 })
  retentionDays: number;

  @Column({ type: "int", default: 0 })
  submissionCount: number;

  /** draft | published | archived */
  @Column({ type: "varchar", length: 16, default: "draft" })
  status: string;

  /** Working draft field definitions (FormFieldDef[]). */
  @Column({ type: "json", nullable: true })
  fields: unknown[] | null;

  /** Published field-definition snapshot served to the public site. */
  @Column({ type: "json", nullable: true })
  publishedFields: unknown[] | null;

  @Column({ type: "int", default: 0 })
  draftVersion: number;

  @Column({ type: "int", default: 0 })
  publishedVersion: number;

  @Column({ type: "datetime", precision: 3, nullable: true })
  publishedAt: Date | null;

  @Column({ type: "char", length: 36, nullable: true })
  updatedByUserId: string | null;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;
}

/**
 * Bounded revision history for forms (newest 100 per form), snapshotting
 * {fields, settings} on create/update/publish/restore — same policy as pages,
 * shared documents and reusable components.
 */
@Entity({ name: "form_revisions" })
@Index("idx_form_revisions_form", ["formId"])
@Index("uq_form_revisions_number", ["formId", "revisionNumber"], { unique: true })
export class FormRevision {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Column({ type: "char", length: 36 })
  formId: string;

  @Column({ type: "int" })
  revisionNumber: number;

  /** Snapshot payload: { fields: FormFieldDef[], settings: FormSettings }. */
  @Column({ type: "json" })
  content: Record<string, unknown>;

  @Column({ type: "varchar", length: 200, nullable: true })
  label: string | null;

  /** create | update | publish | restore */
  @Column({ type: "varchar", length: 24, default: "update" })
  changeKind: string;

  @Column({ type: "char", length: 36, nullable: true })
  createdByUserId: string | null;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;
}

@Entity({ name: "form_fields" })
export class FormField {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_form_fields_form")
  @Column({ type: "char", length: 36 })
  formId: string;

  @Column({ type: "varchar", length: 64 })
  fieldKey: string;

  @Column({ type: "varchar", length: 40 })
  type: string;

  @Column({ type: "varchar", length: 160 })
  label: string;

  @Column({ type: "boolean", default: false })
  required: boolean;

  @Column({ type: "json", nullable: true })
  options: Record<string, unknown> | null;

  @Column({ type: "int", default: 0 })
  sortOrder: number;

  @Column({ type: "varchar", length: 500, nullable: true })
  helpText: string | null;
}

@Entity({ name: "form_submissions" })
export class FormSubmission {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_submissions_site")
  @Column({ type: "char", length: 36 })
  siteId: string;

  @Index("idx_submissions_form")
  @Column({ type: "char", length: 36 })
  formId: string;

  @Column({ type: "json" })
  data: Record<string, unknown>;

  @Column({ type: "varchar", length: 32, default: "new" })
  status: "new" | "read" | "replied" | "spam" | "archived";

  @Column({ type: "varchar", length: 64, nullable: true })
  ipHash: string | null;

  @Column({ type: "varchar", length: 255, nullable: true })
  referrer: string | null;

  @Column({ type: "varchar", length: 16, default: "new" })
  spamScore: string;

  @Column({ type: "varchar", length: 255, nullable: true })
  userAgent: string | null;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;

  @Column({ type: "datetime", nullable: true })
  readAt: Date | null;
}
