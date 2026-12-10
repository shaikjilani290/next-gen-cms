import { Column, Entity, Index, PrimaryColumn } from "typeorm";

/**
 * Bounded revision history for reusable components, mirroring the page and
 * shared-document revision models: every draft save and every publish
 * snapshots the block tree; the newest 100 per component are kept.
 */
@Entity({ name: "reusable_component_revisions" })
@Index("idx_component_revisions_component", ["componentId"])
@Index("uq_component_revisions_number", ["componentId", "revisionNumber"], { unique: true })
export class ReusableComponentRevision {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Column({ type: "char", length: 36 })
  componentId: string;

  @Column({ type: "int" })
  revisionNumber: number;

  /** Snapshot payload: { blocks: ContentBlock[] }. */
  @Column({ type: "json" })
  content: Record<string, unknown>;

  @Column({ type: "varchar", length: 200, nullable: true })
  label: string | null;

  /** autosave | publish | restore | create | update */
  @Column({ type: "varchar", length: 24, default: "autosave" })
  changeKind: string;

  @Column({ type: "char", length: 36, nullable: true })
  createdByUserId: string | null;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;
}