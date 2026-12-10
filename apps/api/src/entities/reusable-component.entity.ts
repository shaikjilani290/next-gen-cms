import { Column, Entity, Index, PrimaryColumn } from "typeorm";

/**
 * A site-owned reusable component: a named block tree that pages can insert as
 * an independent copy or as a linked `component-ref` block. Follows the ADR-018
 * model — draft and published content live side by side with independent
 * version counters; public rendering resolves ONLY `publishedBlocks`.
 */
@Entity({ name: "reusable_components" })
export class ReusableComponent {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_components_site")
  @Column({ type: "char", length: 36 })
  siteId: string;

  @Column({ type: "varchar", length: 160 })
  name: string;

  @Column({ type: "varchar", length: 191, nullable: true })
  description: string | null;

  @Column({ type: "varchar", length: 80, default: "general" })
  category: string;

  @Column({ type: "json", nullable: true })
  tags: string[] | null;

  /** Working draft tree (what the builder edits). */
  @Column({ type: "json" })
  blocks: unknown[];

  /** Immutable-ish published snapshot served to public sites. */
  @Column({ type: "json", nullable: true })
  publishedBlocks: unknown[] | null;

  /** draft | published | archived */
  @Column({ type: "varchar", length: 16, default: "draft" })
  status: string;

  @Column({ type: "int", default: 0 })
  draftVersion: number;

  @Column({ type: "int", default: 0 })
  publishedVersion: number;

  @Column({ type: "datetime", precision: 3, nullable: true })
  publishedAt: Date | null;

  @Column({ type: "char", length: 36, nullable: true })
  createdByUserId: string | null;

  @Column({ type: "char", length: 36, nullable: true })
  updatedByUserId: string | null;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;
}