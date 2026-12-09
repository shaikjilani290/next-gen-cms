import { Column, Entity, Index, PrimaryColumn } from "typeorm";

@Entity({ name: "page_publications" })
export class PagePublication {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_publications_page")
  @Column({ type: "char", length: 36 })
  pageId: string;

  @Column({ type: "char", length: 36 })
  siteId: string;

  @Column({ type: "char", length: 36, nullable: true })
  revisionId: string | null;

  /** Immutable validated snapshot rendered publicly. */
  @Column({ type: "json" })
  content: Record<string, unknown>;

  @Column({ type: "json", nullable: true })
  seo: Record<string, unknown> | null;

  @Column({ type: "int", default: 1 })
  publicationVersion: number;

  @Column({ type: "boolean", default: true })
  isActive: boolean;

  @Column({ type: "datetime", nullable: true })
  scheduledFor: Date | null;

  @Column({ type: "char", length: 36, nullable: true })
  publishedByUserId: string | null;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;
}
