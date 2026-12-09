import { Column, Entity, Index, PrimaryColumn } from "typeorm";

export type JobStatus = "queued" | "processing" | "completed" | "failed" | "canceled";

@Entity({ name: "import_jobs" })
export class ImportJob {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_import_jobs_org")
  @Column({ type: "char", length: 36, nullable: true })
  organizationId: string | null;

  @Column({ type: "char", length: 36, nullable: true })
  siteId: string | null;

  @Column({ type: "char", length: 36, nullable: true })
  createdByUserId: string | null;

  @Column({ type: "varchar", length: 24, default: "queued" })
  status: JobStatus;

  @Column({ type: "int", default: 0 })
  progress: number;

  @Column({ type: "int", default: 0 })
  attempts: number;

  @Column({ type: "varchar", length: 191, nullable: true })
  sourceName: string | null;

  @Column({ type: "varchar", length: 191, nullable: true })
  storageKey: string | null;

  @Column({ type: "char", length: 36, nullable: true })
  resultThemeId: string | null;

  @Column({ type: "json", nullable: true })
  report: Record<string, unknown> | null;

  @Column({ type: "varchar", length: 1000, nullable: true })
  errorMessage: string | null;

  @Column({ type: "datetime", nullable: true })
  startedAt: Date | null;

  @Column({ type: "datetime", nullable: true })
  finishedAt: Date | null;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;
}

@Entity({ name: "publish_jobs" })
export class PublishJob {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_publish_jobs_site")
  @Column({ type: "char", length: 36 })
  siteId: string;

  @Column({ type: "varchar", length: 32, default: "site" })
  kind: "site" | "page" | "scheduled";

  @Column({ type: "char", length: 36, nullable: true })
  pageId: string | null;

  @Column({ type: "varchar", length: 24, default: "queued" })
  status: JobStatus;

  @Column({ type: "int", default: 0 })
  attempts: number;

  @Column({ type: "json", nullable: true })
  result: Record<string, unknown> | null;

  @Column({ type: "varchar", length: 1000, nullable: true })
  errorMessage: string | null;

  @Column({ type: "datetime", nullable: true })
  runAt: Date | null;

  @Column({ type: "datetime", nullable: true })
  startedAt: Date | null;

  @Column({ type: "datetime", nullable: true })
  finishedAt: Date | null;

  @Column({ type: "char", length: 36, nullable: true })
  requestedByUserId: string | null;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;
}
