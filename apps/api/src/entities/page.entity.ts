import { Column, Entity, Index, PrimaryColumn, VersionColumn } from "typeorm";

/**
 * Pages always store the working draft content. Published output lives in
 * `page_publications` as immutable validated snapshots.
 */
@Index("uq_pages_site_slug", ["siteId", "slug"], { unique: true })
@Entity({ name: "pages" })
export class Page {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_pages_site")
  @Column({ type: "char", length: 36 })
  siteId: string;

  @Column({ type: "varchar", length: 191 })
  slug: string;

  @Column({ type: "varchar", length: 191 })
  title: string;

  @Column({ type: "varchar", length: 24, default: "draft" })
  status: "draft" | "in_review" | "published" | "archived";

  @Column({ type: "boolean", default: false })
  isHomepage: boolean;

  @Column({ type: "boolean", default: false })
  isDynamic: boolean;

  @Column({ type: "char", length: 36, nullable: true })
  collectionId: string | null;

  @Column({ type: "json" })
  content: Record<string, unknown>;

  @Column({ type: "char", length: 36, nullable: true })
  layoutId: string | null;

  @Column({ type: "varchar", length: 120, nullable: true })
  sourceThemeId: string | null;

  @Column({ type: "int", default: 0 })
  sortOrder: number;

  @Column({ type: "datetime", nullable: true })
  publishedAt: Date | null;

  @Column({ type: "varchar", length: 36, nullable: true })
  lastEditedByUserId: string | null;

  @Column({ type: "char", length: 36, nullable: true })
  createdByUserId: string | null;

  @VersionColumn({ type: "int", default: 1 })
  version: number;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;

  @Column({ type: "datetime", precision: 3, nullable: true })
  deletedAt: Date | null;
}
