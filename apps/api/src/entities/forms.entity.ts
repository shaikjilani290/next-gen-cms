import { Column, Entity, Index, PrimaryColumn } from "typeorm";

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

  @Column({ type: "varchar", length: 48 })
  publicKey: string;

  @Column({ type: "json", nullable: true })
  settings: Record<string, unknown> | null;

  @Column({ type: "boolean", default: true })
  isActive: boolean;

  @Column({ type: "int", default: 365 })
  retentionDays: number;

  @Column({ type: "int", default: 0 })
  submissionCount: number;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;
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
