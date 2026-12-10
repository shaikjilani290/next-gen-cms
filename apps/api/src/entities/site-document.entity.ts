import { Column, Entity, Index, PrimaryColumn } from "typeorm";

/**
 * A versioned shared website document: the global header, global footer or the
 * global design-token set. Each document keeps an independent DRAFT and
 * PUBLISHED payload plus a version counter per side, so editing a draft never
 * changes what public visitors see until an explicit publish (ADR-018).
 */
@Entity({ name: "site_documents" })
@Index("uq_site_documents_site_kind", ["siteId", "kind"], { unique: true })
export class SiteDocument {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Column({ type: "char", length: 36 })
  siteId: string;

  /** header | footer | styles (layout:/menu:/component: kinds reserved for later phases) */
  @Column({ type: "varchar", length: 32 })
  kind: string;

  /** Working draft payload, e.g. { blocks: ContentBlock[] } or { light: DesignTokenSet, dark }. */
  @Column({ type: "json", nullable: true })
  draft: Record<string, unknown> | null;

  /** Immutable-ish published payload served to the public site. */
  @Column({ type: "json", nullable: true })
  published: Record<string, unknown> | null;

  @Column({ type: "int", default: 0 })
  draftVersion: number;

  @Column({ type: "int", default: 0 })
  publishedVersion: number;

  @Column({ type: "datetime", precision: 3, nullable: true })
  publishedAt: Date | null;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;
}