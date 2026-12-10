import { Column, Entity, Index, PrimaryColumn } from "typeorm";

/**
 * Bounded revision history for shared site documents (header/footer/styles),
 * mirroring the page revision model: every draft save and every publish
 * snapshots the payload; the newest 100 per (site, kind) are kept.
 */
@Entity({ name: "site_document_revisions" })
@Index("idx_site_doc_revisions_site_kind", ["siteId", "kind"])
@Index("uq_site_doc_revisions_number", ["siteId", "kind", "revisionNumber"], { unique: true })
export class SiteDocumentRevision {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Column({ type: "char", length: 36 })
  siteId: string;

  @Column({ type: "varchar", length: 32 })
  kind: string;

  @Column({ type: "int" })
  revisionNumber: number;

  @Column({ type: "json" })
  content: Record<string, unknown>;

  @Column({ type: "varchar", length: 200, nullable: true })
  label: string | null;

  /** autosave | publish | restore | reset */
  @Column({ type: "varchar", length: 24, default: "autosave" })
  changeKind: string;

  @Column({ type: "char", length: 36, nullable: true })
  createdByUserId: string | null;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;
}